import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENT_BY_CODE } from "../../lib/agency/agents.ts";
import { agentView, type RuntimeRow } from "../../lib/agency/status.ts";
import { classifyPayload } from "../../lib/agency/payload.ts";

const row = (o: Partial<RuntimeRow>): RuntimeRow => ({ agent_code: "COPY", is_test: false, pending: 0, in_progress: 0, done: 0, blocked: 0, failed: 0,
  last_run_at: null, last_success_at: null, last_error_at: null, last_error: null, usd_paid: 0, usd_synthetic: 0, ...o });
const base = { agent: AGENT_BY_CODE.COPY, registered: true, paused: false, providerState: "PROVIDER_NOT_CONFIGURED" as const, rows: [] };

test("P2-01 holatlar: ulanmagan / o'chiq / ishlayapti", () => {
  assert.equal(agentView({ ...base, registered: false }).state, "NOT_CONFIGURED");
  assert.equal(agentView({ ...base, paused: true }).state, "DISABLED");
  assert.equal(agentView({ ...base, dbStatus: "disabled" }).state, "DISABLED");
  assert.equal(agentView({ ...base, rows: [row({ in_progress: 1 })] }).state, "RUNNING");
});

test("P2-01 LLM agent providersiz — MOCK_ONLY, mock sinovdan keyin READY_FOR_TEST (READY emas)", () => {
  assert.equal(agentView(base).state, "MOCK_ONLY");
  const v = agentView({ ...base, rows: [row({ is_test: true, done: 1, last_success_at: "2026-12-21T10:00:00Z" })] });
  assert.equal(v.state, "READY_FOR_TEST");
  assert.equal(v.mode, "TEST_ONLY");
  assert.equal(agentView({ ...base, providerState: "BILLING_APPROVAL_REQUIRED" }).state, "CONFIGURED");
  assert.equal(agentView({ ...base, providerState: "READY" }).state, "READY");
});

test("P2-01 oxirgi xato muvaffaqiyatdan keyin — FAILED/BLOCKED; deterministik agent READY", () => {
  const failed = agentView({ ...base, rows: [row({ failed: 1, last_error_at: "2026-12-21T11:00:00Z", last_success_at: "2026-12-21T10:00:00Z", last_error: "503" })] });
  assert.equal(failed.state, "FAILED");
  assert.equal(failed.lastError, "503");
  assert.equal(agentView({ ...base, rows: [row({ blocked: 2, last_error_at: "2026-12-21T11:00:00Z" })] }).state, "BLOCKED");
  assert.equal(agentView({ ...base, agent: AGENT_BY_CODE.ANALYST }).state, "READY");
});

test("P2-02 prompt paketi turi aniq tekshiriladi", () => {
  const ok = classifyPayload({ summary: "LLM yo'q", prompt_package: { system: "s", user: "u", instruction_doc: "https://x" } });
  assert.equal(ok.kind, "prompt_package");
  assert.equal(classifyPayload({ summary: "x", prompt_package: "matn" }).kind, "unknown");
  assert.equal(classifyPayload({ summary: "x", prompt_package: { system: 1, user: "u" } }).kind, "unknown");
  assert.equal(classifyPayload({ summary: "Hisobot", metrics: { a: 1 }, synthetic: true }).kind, "report");
  assert.equal(classifyPayload(null, "BLOCKED", "LLM yo'q").kind, "blocked");
  assert.equal(classifyPayload(null, "FAILED", "503").kind, "error");
  assert.equal(classifyPayload("oddiy matn").kind, "text");
  assert.equal(classifyPayload([1, 2]).kind, "unknown");
});
