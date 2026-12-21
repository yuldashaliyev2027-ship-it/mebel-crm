// 7 agent E2E (mock provider) — FAQAT lokal Supabase'da (scripts/demo/setup-local.sh seed'i bilan).
// Ishga tushirish: npm run test:integration  (NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321, SUPABASE_SERVICE_ROLE_KEY=lokal kalit)
// Hech qanday pullik AI, Telegram yoki tashqi chaqiruv yo'q: mock provider, tashqi amallar production'dan tashqarida bloklangan.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createFromCommand, processQueue, crmMetrics } from "../../lib/agency/runner.ts";
import { tashkentDate } from "../../lib/agency/ids.ts";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_);
const CAMPAIGN = "Ibrat Mebel uchun divanlar bo'yicha 7 kunlik marketing kampaniyasini tayyorlash.";
const RUN = `e2e-${Date.now()}`;

let db: SupabaseClient;
let cid: string;

type Row = { id: string; code: string; agent_code: string; status: string; is_test: boolean; attempts: number; error_kind: string | null;
  error_log: string | null; output: Record<string, unknown> | null; parent_id: string | null; next_attempt_at: string | null; environment: string };

async function kids(parentId: string): Promise<Row[]> {
  const { data, error } = await db.from("ai_tasks").select("*").eq("parent_id", parentId).order("created_at");
  if (error) throw error;
  return data as Row[];
}
async function task(id: string): Promise<Row> {
  const { data, error } = await db.from("ai_tasks").select("*").eq("id", id).single();
  if (error) throw error;
  return data as Row;
}
async function drain(max = 12) {
  let total = 0;
  for (let i = 0; i < max; i++) {
    const r = await processQueue(db, { limit: 10, deadlineMs: 30_000 });
    total += r.processed;
    if (!r.processed) break;
  }
  return total;
}
/** Bitta agentga TEST topshiriq; bola topshiriq kirishiga mock simulyatsiya qo'shiladi (ishlov boshlanishidan oldin). */
async function single(kind: "copywriter" | "content" | "seo", text: string, simulate?: string) {
  const r = await createFromCommand(db, { companyId: cid, kind, text, actor: "test:e2e", isTest: true, sourceRequest: `${RUN}:${kind}:${text}` });
  const [k] = await kids(r.parent.id);
  if (simulate) {
    const { error } = await db.from("ai_tasks").update({ input: { ...(k as unknown as { input: object }).input ?? {}, mock_simulate: simulate } }).eq("id", k.id);
    if (error) throw error;
  }
  return { parent: r.parent, child: k };
}

before(async () => {
  if (!LOCAL || !KEY) return;
  db = createClient(URL_, KEY, { auth: { persistSession: false } });
  const { data } = await db.from("companies").select("id").eq("name", "Ibrat Mebel (DEMO)").single();
  cid = data!.id;
  await db.rpc("ai_ensure_agents", { p_company: cid }); // test — server sifatida aniq ulash
});

const t = (name: string, fn: () => Promise<void>) => test(name, { skip: !LOCAL || !KEY ? "lokal Supabase yo'q" : false }, fn);

t("muhit: lokal baza, production emas", async () => {
  assert.ok(LOCAL);
  assert.ok(!URL_.includes("supabase.co"));
});

t("moliya: real sof 700 000, TEST alohida (agentlik ko'rsatkichi)", async () => {
  const today = tashkentDate();
  const m0 = today.slice(0, 8) + "01";
  const real = await crmMetrics(db, cid, m0, today);
  const test_ = await crmMetrics(db, cid, m0, today, { isTest: true });
  assert.equal(real.cashNet, 700_000);
  assert.equal(test_.cashIn, 50_400_000);
});

let campaignParent = "";
t("kampaniya: CEO 6 agentga taqsimlaydi, TEST- ID, idempotent", async () => {
  const r = await createFromCommand(db, { companyId: cid, kind: "campaign", text: CAMPAIGN, actor: "test:e2e", isTest: true, sourceRequest: `${RUN}:campaign` });
  campaignParent = r.parent.id;
  assert.equal(r.duplicate, false);
  assert.match(r.parent.code, /^TEST-/);
  const k = await kids(r.parent.id);
  assert.deepEqual(k.map((x) => x.agent_code).sort(), ["ANALYST", "CONTENT", "COPY", "SEO", "SMM", "TARGET"]);
  assert.ok(k.every((x) => x.is_test && /^TEST-/.test(x.code)), "bola topshiriqlar TEST kontekstini meros oladi");
  // Bir xil so'rov qayta kelsa — yangi topshiriq yaratilmaydi
  const again = await createFromCommand(db, { companyId: cid, kind: "campaign", text: CAMPAIGN, actor: "test:e2e", isTest: true, sourceRequest: `${RUN}:campaign` });
  assert.equal(again.duplicate, true);
  assert.equal(again.parent.id, r.parent.id);
});

t("kampaniya: agentlar natija beradi, CEO QC, Boss tasdig'isiz keyingi bosqich boshlanmaydi", async () => {
  await drain();
  let by = Object.fromEntries((await kids(campaignParent)).map((x) => [x.agent_code, x]));
  for (const code of ["CONTENT", "SEO", "ANALYST"]) assert.equal(by[code].status, "DONE", `${code}: ${by[code].status} ${by[code].error_log ?? ""}`);
  assert.equal(by.COPY.status, "APPROVAL", `COPY Boss tasdig'isiz chiqmaydi: ${by.COPY.status}`);
  // SMM va TARGET Copywriter matniga bog'liq — tasdiqlanmaguncha boshlanmaydi
  assert.equal(by.SMM.status, "BACKLOG");
  assert.equal(by.TARGET.status, "BACKLOG");
  assert.equal((await task(campaignParent)).status, "BACKLOG", "CEO xulosasi hamma bosqich tugamaguncha yo'q");

  // Boss tasdiqlaydi (har bosqichda) — qolgan agentlar ishlaydi
  for (let round = 0; round < 4; round++) {
    const pending = (await kids(campaignParent)).filter((y) => y.status === "APPROVAL");
    if (!pending.length) break;
    for (const x of pending) {
      const { error } = await db.rpc("ai_decide_task", { p_task: x.id, p_approve: true, p_note: "e2e: Boss", p_actor: "boss" });
      assert.ifError(error);
    }
    await drain();
  }
  const k = await kids(campaignParent);
  by = Object.fromEntries(k.map((x) => [x.agent_code, x]));
  for (const code of ["CONTENT", "COPY", "SMM", "SEO", "TARGET", "ANALYST"]) assert.equal(by[code].status, "DONE", `${code}: ${by[code].status} ${by[code].error_log ?? ""}`);
  for (const code of ["CONTENT", "COPY", "SMM", "SEO", "TARGET"]) {
    assert.equal(by[code].output?.synthetic, true, `${code} natijasi SINTETIK deb belgilangan`);
    assert.equal(by[code].output?.provider, "mock");
  }
  assert.notEqual(by.ANALYST.output?.synthetic, true, "Analyst — haqiqiy CRM hisob-kitobi (mock emas)");
  assert.ok(JSON.stringify(by.SMM.output).includes("7-kun"), "SMM 7 kunlik kalendar");
  // Audit: har LLM chaqiruvi yozilgan va mock ekani ko'rsatilgan, xarajat 0
  const { data: logs } = await db.from("ai_audit_log").select("action, details, is_test").in("task_id", k.map((x) => x.id));
  const calls = (logs ?? []).filter((l) => l.action === "llm.call");
  assert.equal(calls.length, 5);
  assert.ok(calls.every((l) => (l.details as { synthetic?: boolean }).synthetic === true && (l.details as { usd?: number }).usd === 0 && l.is_test));
  // Tashqi amallar bajarilmagan
  const { data: ext } = await db.from("ai_external_actions").select("status").eq("company_id", cid).eq("status", "EXECUTED");
  assert.equal((ext ?? []).length, 0);
});

t("CEO yakuniy xulosa: sintetik natijalar soni ochiq aytilgan", async () => {
  await drain();
  const p = await task(campaignParent);
  assert.ok(["DONE", "APPROVAL"].includes(p.status), `CEO: ${p.status} ${p.error_log ?? ""}`);
  assert.match(String(p.output?.summary ?? ""), /SINTETIK/);
});

t("CEO QC: ichki 800 000 so'm ko'rsatkichi bloklanmaydi", async () => {
  const { child } = await single("content", "Divanlar bo'yicha ichki haftalik xulosa", "internal_800k");
  await drain();
  const r = await task(child.id);
  assert.equal(r.status, "DONE", `${r.status}: ${r.error_log ?? ""}`);
  assert.ok(JSON.stringify(r.output).includes("800 000"));
});

t("CEO QC: tasdiqlanmagan reklama narxi bloklanadi, 3 marta qayta urinilmaydi", async () => {
  const { child } = await single("copywriter", "Divan Milano uchun aksiya posti", "unverified_price");
  await drain();
  const r = await task(child.id);
  assert.equal(r.status, "BLOCKED", `${r.status}: ${r.error_log ?? ""}`);
  assert.equal(r.attempts, 1);
  assert.match(r.error_log ?? "", /UNVERIFIED_PRICE|narx/i);
});

t("ishchi: timeout — AbortController, backoff bilan qayta navbat", async () => {
  process.env.AI_LLM_TIMEOUT_MS = "300";
  try {
    const { child } = await single("seo", "Timeout sinovi", "timeout");
    await processQueue(db, { limit: 10, deadlineMs: 30_000 });
    const r = await task(child.id);
    assert.equal(r.error_kind, "TIMEOUT");
    assert.equal(r.status, "READY");
    assert.ok(Date.parse(r.next_attempt_at!) > Date.now(), "backoff: keyingi urinish kelajakda");
  } finally {
    delete process.env.AI_LLM_TIMEOUT_MS;
  }
});

t("ishchi: provider vaqtincha ishlamasa — TRANSIENT, urinishlar chegarasida dead-letter", async () => {
  const { child } = await single("seo", "Provider 503 sinovi", "unavailable");
  for (let i = 0; i < 5; i++) {
    await db.from("ai_tasks").update({ next_attempt_at: new Date().toISOString() }).eq("id", child.id).eq("status", "READY");
    await processQueue(db, { limit: 10, deadlineMs: 30_000 });
  }
  const r = await task(child.id);
  assert.equal(r.status, "FAILED");
  assert.equal(r.error_kind, "EXHAUSTED");
  assert.ok(r.attempts <= 3);
});

t("ishchi: ikki parallel ishchi bitta topshiriqni ikki marta bajarmaydi", async () => {
  const made = await Promise.all([1, 2, 3, 4].map((i) => single("seo", `Parallel sinov ${i}`)));
  const [a, b] = await Promise.all([processQueue(db, { limit: 10, deadlineMs: 30_000 }), processQueue(db, { limit: 10, deadlineMs: 30_000 })]);
  const codes = [...a.results, ...b.results].map((x) => x.code);
  assert.equal(new Set(codes).size, codes.length, "takroriy ishlov yo'q");
  for (const m of made) assert.equal((await task(m.child.id)).status, "DONE");
});

t("ishchi: lease muddati o'tsa topshiriq tiklanadi (backoff), eski ishchi natijasi rad etiladi", async () => {
  const { child } = await single("seo", "Recovery sinovi");
  await processQueue(db, { limit: 0 }); // faqat promote (BACKLOG → READY)
  const env = (await task(child.id)).environment;
  // Ishchi topshiriqni oldi va "o'ldi" (yakunlamadi)
  const { data: claimed, error } = await db.rpc("ai_claim_tasks", { p_limit: 20, p_lease_seconds: 60, p_environment: env });
  assert.ifError(error);
  const mine = (claimed as { id: string; lease_id: string }[]).find((x) => x.id === child.id);
  assert.ok(mine, "topshiriq band qilindi");
  // Boshqa band qilinganlarni bo'shatamiz, o'zimiznikida lease muddatini o'tkazamiz (soat o'rniga)
  await db.from("ai_tasks").update({ locked_until: new Date(Date.now() - 1000).toISOString() })
    .in("id", (claimed as { id: string }[]).map((x) => x.id));
  await processQueue(db, { limit: 0 });
  await db.rpc("ai_claim_tasks", { p_limit: 1, p_lease_seconds: 60, p_environment: env }); // recovery bosqichi (tiklangan topshiriq backoff tufayli olinmaydi)
  let r = await task(child.id);
  assert.equal(r.status, "READY");
  assert.equal(r.error_kind, "TIMEOUT");
  assert.ok(Date.parse(r.next_attempt_at!) > Date.now(), "eksponensial backoff");
  // Backoff tugadi deb hisoblaymiz — yangi ishchi yakunlaydi
  await db.from("ai_tasks").update({ next_attempt_at: new Date().toISOString() }).eq("status", "READY").eq("company_id", cid).eq("is_test", true);
  await drain();
  r = await task(child.id);
  assert.equal(r.status, "DONE", `${r.status} ${r.error_log ?? ""}`);
  const late = await db.rpc("ai_finish_task", { p_task: child.id, p_ok: true, p_output: { summary: "kech" }, p_error: null, p_blocked: false, p_actor: "agent:SEO", p_lease: mine.lease_id, p_error_kind: null });
  assert.ok(late.error, "eski lease bilan yakunlash rad etildi");
});

t("bekor qilish: CANCELLED, keyin ishlanmaydi", async () => {
  const { child } = await single("seo", "Bekor qilish sinovi");
  const { error } = await db.rpc("ai_cancel_task", { p_task: child.id, p_note: "e2e", p_actor: "boss" });
  assert.ifError(error);
  await drain();
  assert.equal((await task(child.id)).status, "CANCELLED");
});

t("real topshiriq: mock ishlatilmaydi — provider yo'q bo'lsa prompt paketi bilan BLOCKED", async () => {
  const r = await createFromCommand(db, { companyId: cid, kind: "seo", text: "Real SEO reja (provider yo'q)", actor: "test:e2e", isTest: false, sourceRequest: `${RUN}:real-seo` });
  await drain();
  const [k] = await kids(r.parent.id);
  assert.equal(k.is_test, false);
  assert.equal(k.status, "BLOCKED");
  assert.equal(k.error_kind, "CONFIG");
  assert.ok((k.output as { prompt_package?: { system?: string } })?.prompt_package?.system, "prompt paketi turi to'g'ri");
  assert.notEqual(k.output?.synthetic, true);
});

t("real Analyst: haqiqiy CRM bo'yicha (TEST to'lovlarsiz)", async () => {
  const r = await createFromCommand(db, { companyId: cid, kind: "analytics", text: "Joriy oy CRM tahlili", actor: "test:e2e", isTest: false, sourceRequest: `${RUN}:real-an` });
  await drain();
  const [k] = await kids(r.parent.id);
  assert.equal(k.status, "DONE", `${k.status} ${k.error_log ?? ""}`);
  const s = JSON.stringify(k.output);
  assert.ok(!s.includes("50 400 000") && !s.includes("50400000"), "TEST avansi real tahlilda yo'q");
  assert.ok(s.includes("700 000") || s.includes("700000"), "real sof kirim 700 000");
});
