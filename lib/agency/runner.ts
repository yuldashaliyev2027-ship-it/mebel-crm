import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AGENT_BY_CODE, type AgentCode } from "./agents.ts";
import { plan, review, type CommandKind } from "./ceo.ts";
import { buildReport, fmtKpi, rowFromSheet, type KpiResult } from "./kpi.ts";
import { idempotencyKey, tashkentDate } from "./ids.ts";
import { chooseProvider, complete, MOCK_SIMULATIONS, ProviderError, remainingBudget, type MockSimulation, type ProviderId } from "./providers.ts";
import { readRange, sheetsStatus } from "./sheets.ts";
import { assertPaidAllowed, GuardError } from "./guard.ts";
import { deploymentGuard } from "../deploy-guard.ts";
import type { VerifiedFact } from "./qc.ts";

type Admin = SupabaseClient;

export type AiTask = {
  id: string;
  company_id: string;
  code: string;
  parent_id: string | null;
  agent_code: AgentCode;
  title: string;
  description: string | null;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  status: string;
  priority: string;
  approval_required: boolean;
  approval_status: string;
  attempts: number;
  max_attempts: number;
  is_test: boolean;
  environment: string;
  lease_id: string | null;
  error_log: string | null;
  created_at: string;
  updated_at: string;
};

/** Ilova muhiti — topshiriq doirasi (P1-02) */
export function taskEnvironment(): "production" | "preview" | "development" | "test" {
  return deploymentGuard(process.env).env;
}

// ---------------------------------------------------------------------
// Boss → CEO: topshiriq yaratish — bitta tranzaksiyada (ai_create_plan), idempotent (P1-02)
// Kalit doirasi: kompaniya + muhit + TEST/real (bazada) + buyruq turi + manba so'rovi.
// sourceRequest: Telegram update_id yoki web forma nonce'i. Yo'q bo'lsa — (matn, kun).
// ---------------------------------------------------------------------
export async function createFromCommand(
  admin: Admin,
  opts: { companyId: string; kind: CommandKind; text: string; actor: string; isTest?: boolean; sourceRequest?: string | null },
): Promise<{ parent: AiTask; children: AiTask[]; duplicate: boolean }> {
  const p = plan(opts.kind, opts.text);
  const env = taskEnvironment();
  const isTest = !!opts.isTest;
  const key = idempotencyKey(opts.companyId, env, isTest ? "test" : "real", p.kind, opts.actor,
    opts.sourceRequest ? `req:${opts.sourceRequest}` : `${p.goal}|${tashkentDate()}`);

  const { data, error } = await admin.rpc("ai_create_plan", {
    p_company: opts.companyId,
    p_environment: env,
    p_is_test: isTest,
    p_key: key,
    p_parent: {
      title: `Boss topshirig'i: ${p.goal}`.slice(0, 200),
      description: `CEO rejasi: ${p.steps.map((s) => `${s.step}) ${AGENT_BY_CODE[s.agent].name}`).join(" → ")}`,
      input: { kind: p.kind, text: opts.text, plan: p },
      child_input: { text: opts.text, kind: p.kind },
      priority: p.steps.some((s) => s.priority === "P0") ? "P0" : "P1",
      kpi: p.steps.map((s) => s.kpi).join("; ").slice(0, 500),
      created_by: opts.actor.startsWith("tg:") ? "telegram" : "boss",
      source_request: opts.sourceRequest ?? null,
    },
    p_steps: p.steps.map((s) => ({
      step: s.step, agent: s.agent, title: s.title.slice(0, 200), description: s.description, kpi: s.kpi,
      priority: s.priority, approval_required: s.approvalRequired, depends_on: s.dependsOn,
    })),
  });
  if (error) throw new Error(`Topshiriq yaratilmadi: ${error.message}`);
  const r = data as { parent_id: string; duplicate: boolean };
  const { data: parent } = await admin.from("ai_tasks").select("*").eq("id", r.parent_id).single<AiTask>();
  const { data: kids } = await admin.from("ai_tasks").select("*").eq("parent_id", r.parent_id).order("created_at");
  if (!parent) throw new Error("Topshiriq o'qilmadi");
  return { parent, children: (kids ?? []) as AiTask[], duplicate: r.duplicate };
}

// ---------------------------------------------------------------------
// Bog'liqliklar: oldingi qadam DONE bo'lsa keyingisi READY.
// CEO yakuni: barcha bolalar YAKUNIY holatda (DONE/FAILED/BLOCKED/CANCELLED) va kamida bittasi DONE —
// bitta agent yiqilsa ham mustaqil natijalar yo'qolmaydi, yakun "qisman" deb halol yoziladi.
// ---------------------------------------------------------------------
const TERMINAL = new Set(["DONE", "FAILED", "BLOCKED", "CANCELLED"]);

type BacklogRow = Pick<AiTask, "id" | "company_id" | "parent_id" | "agent_code" | "input" | "status">;

/** BACKLOG → READY: bog'liqliklari DONE bo'lganlar. So'rovlar soni backlog hajmiga bog'liq emas
 *  (avval har topshiriq uchun alohida so'rov — N+1 — edi: 56 ta backlogda ~7 s, navbat muddatga sig'masdi). */
export async function promoteReady(admin: Admin, companyId?: string): Promise<number> {
  let q = admin.from("ai_tasks").select("id, company_id, parent_id, agent_code, input, status").eq("status", "BACKLOG").limit(200);
  if (companyId) q = q.eq("company_id", companyId);
  const { data: backlog } = await q;
  const rows = (backlog ?? []) as BacklogRow[];
  if (!rows.length) return 0;

  const roots = rows.filter((t) => t.agent_code === "CEO" && !t.parent_id).map((t) => t.id);
  const depIds = [...new Set(rows.flatMap((t) => (t.agent_code === "CEO" && !t.parent_id ? [] : ((t.input?.depends_on as string[] | undefined) ?? []))))];
  const chunks = <T,>(a: T[], n = 100) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

  const kidsBy = new Map<string, string[]>();
  for (const c of chunks(roots)) {
    const { data } = await admin.from("ai_tasks").select("parent_id, status").in("parent_id", c);
    for (const k of (data ?? []) as { parent_id: string; status: string }[]) kidsBy.set(k.parent_id, [...(kidsBy.get(k.parent_id) ?? []), k.status]);
  }
  const depBy = new Map<string, { id: string; status: string; output: unknown }>();
  for (const c of chunks(depIds)) {
    const { data } = await admin.from("ai_tasks").select("id, status, output").in("id", c);
    for (const d of (data ?? []) as { id: string; status: string; output: unknown }[]) depBy.set(d.id, d);
  }

  let promoted = 0;
  for (const t of rows) {
    if (t.agent_code === "CEO" && !t.parent_id) {
      const kids = kidsBy.get(t.id) ?? [];
      if (!kids.length || kids.some((k) => !TERMINAL.has(k)) || !kids.includes("DONE")) continue;
    } else {
      const deps = (t.input?.depends_on as string[] | undefined) ?? [];
      if (!deps.length) continue;
      const depRows = deps.map((id) => depBy.get(id));
      if (depRows.some((d) => !d || d.status !== "DONE")) continue;
      const previous = depRows.map((d) => d!.output);
      await admin.from("ai_tasks").update({ input: { ...t.input, previous } }).eq("id", t.id).eq("status", "BACKLOG");
    }
    const { error } = await admin.from("ai_tasks").update({ status: "READY", next_attempt_at: new Date().toISOString() }).eq("id", t.id).eq("status", "BACKLOG");
    if (!error) promoted++;
  }
  return promoted;
}

// ---------------------------------------------------------------------
// Analyst: CRM (Supabase) dan haqiqiy ma'lumot
// ---------------------------------------------------------------------
const SOURCE_LABEL: Record<string, string> = {
  instagram: "Instagram", telegram: "Telegram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook",
  phone: "Telefon", referral: "Tavsiya", zayd_market: "Mebel Market", other: "Boshqa",
};

export type CrmMetrics = {
  period: { from: string; to: string };
  leads: number;
  wonLeads: number;
  leadConversion: number | null;
  bySource: { source: string; leads: number; won: number; conversion: number | null }[];
  orders: number;
  ordersValue: number;
  avgOrderValue: number | null;
  cashIn: number;
  refunds: number;
  cashOut: number;
  cashNet: number;
  marketingSpend: null; // CRM'da reklama xarajati alohida yuritilmaydi → MISSING
  cpl: null;
  cac: null;
  roas: null;
};

/**
 * CRM davr ko'rsatkichlari — bazadagi yagona hisob (crm_period_metrics → cash_totals).
 * PostgREST qator limiti yo'q, yarim ochiq Toshkent davri, TEST/real konteksti aniq:
 * TEST vazifa faqat TEST ma'lumotni, real vazifa faqat real ma'lumotni ko'radi (QA P0-01/P0-03/P1-03).
 * `db` — foydalanuvchi sessiyasi (RLS + has_perm) yoki cron uchun admin mijoz.
 */
const fmtSom = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/\u00a0/g, " ");

export async function crmMetrics(
  db: Admin,
  companyId: string,
  from: string,
  to: string,
  opts: { isTest?: boolean } = {},
): Promise<CrmMetrics> {
  const { data, error } = await db.rpc("crm_period_metrics", { p_company: companyId, p_from: from, p_to: to, p_test: !!opts.isTest });
  if (error) throw new Error(`CRM o'qilmadi: ${error.message}`);
  type Rpc = {
    leads: number; won: number; orders: number; orders_value: number;
    by_source: { source: string; leads: number; won: number }[];
    cash: { received: number; refunds: number; out: number; net: number };
  };
  const r = data as Rpc;
  const leads = Number(r.leads);
  const wonLeads = Number(r.won);
  const orders = Number(r.orders);
  const ordersValue = Number(r.orders_value);
  const cashIn = Number(r.cash.received) - Number(r.cash.refunds);

  return {
    period: { from, to },
    leads,
    wonLeads,
    leadConversion: leads ? wonLeads / leads : null,
    bySource: (r.by_source ?? [])
      .map((b) => ({ source: SOURCE_LABEL[b.source] ?? b.source, leads: Number(b.leads), won: Number(b.won), conversion: b.leads ? b.won / b.leads : null }))
      .sort((a, b) => b.leads - a.leads),
    orders,
    ordersValue,
    avgOrderValue: orders ? ordersValue / orders : null,
    cashIn,
    refunds: Number(r.cash.refunds),
    cashOut: Number(r.cash.out),
    cashNet: Number(r.cash.net),
    marketingSpend: null,
    cpl: null,
    cac: null,
    roas: null,
  };
}

function monthStart(d = tashkentDate()) {
  return d.slice(0, 8) + "01";
}

async function runAnalyst(admin: Admin, t: AiTask): Promise<Record<string, unknown>> {
  const src = String(t.input.source ?? "crm");
  if (src === "sheet") {
    if (!sheetsStatus().configured) {
      throw new GuardError("EXTERNAL_BLOCKED", "Google Sheets service account ulanmagan (GOOGLE_SERVICE_ACCOUNT_JSON)");
    }
    const range = String(t.input.range ?? "QA_KPI_TEST_ONLY!A1:W200");
    const values = await readRange(range);
    const rows = values.slice(1).filter((r) => r.some((c) => String(c ?? "").trim())).map((r, i) => rowFromSheet(r, i + 2));
    const rep = buildReport(rows);
    return {
      summary: rep.summary.join(" "),
      data_status: rep.dataStatus,
      totals: Object.fromEntries(Object.entries(rep.totals.kpi).map(([k, v]) => [k, fmtKpi(k as keyof KpiResult, v)])),
      issues: rep.issues,
      rows: rep.rows.map((r) => ({ row: r.row, channel: r.channel, status: r.status, kpi: r.kpi })),
      sources: [`Google Sheets: ${range}`],
      is_test: t.is_test || /_TEST_ONLY/.test(range),
    };
  }
  const from = String(t.input.from ?? monthStart());
  const to = String(t.input.to ?? tashkentDate());
  // TEST topshiriq — TEST CRM ma'lumoti, real — real (P1-03). Kontekst topshiriqdan, agentdan emas.
  const m = await crmMetrics(admin, t.company_id, from, to, { isTest: t.is_test });
  const missing = ["Reklama xarajati (Meta/Google Ads ulanmagan, CRM'da alohida yuritilmaydi) — CPL, CAC, ROAS: N/A"];
  if (m.leads === 0) missing.push("Davrda lid yo'q — konversiya N/A");
  const summary =
    `${from} – ${to}: ${m.leads} ta lid, ${m.wonLeads} tasi sotuvga aylangan` +
    (m.leadConversion !== null ? ` (${(m.leadConversion * 100).toFixed(1)}%)` : "") +
    `; ${m.orders} ta buyurtma, kassaga ${fmtSom(m.cashIn)} so'm tushgan (qaytarishlar ayirilgan), ` +
    `chiqim ${fmtSom(m.cashOut)} so'm, kassa sof ${fmtSom(m.cashNet)} so'm.`;
  return {
    summary,
    data_status: m.leads || m.orders ? "VERIFIED" : "MISSING",
    metrics: m,
    missing_data: missing,
    sources: [`Supabase CRM: crm_period_metrics (is_test=${t.is_test})`],
    is_test: t.is_test,
  };
}

async function runCeoSummary(admin: Admin, t: AiTask): Promise<Record<string, unknown>> {
  const { data: kids } = await admin.from("ai_tasks").select("code, agent_code, title, output, status, error_log").eq("parent_id", t.id).order("created_at");
  const parts = (kids ?? []).map((k) => ({
    task: k.code,
    agent: AGENT_BY_CODE[k.agent_code as AgentCode]?.name ?? k.agent_code,
    status: k.status,
    synthetic: !!(k.output as { synthetic?: boolean } | null)?.synthetic,
    summary: k.status === "DONE" ? ((k.output as { summary?: string } | null)?.summary ?? "") : `${k.status}: ${(k.error_log ?? "").slice(0, 200)}`,
  }));
  const done = parts.filter((p) => p.status === "DONE").length;
  const synthetic = parts.filter((p) => p.synthetic).length;
  const outcome = done === parts.length ? "COMPLETE" : "PARTIAL";
  return {
    summary:
      `${t.is_test ? "🧪 TEST — " : ""}Boss topshirig'i: ${done}/${parts.length} qadam bajarildi` +
      (outcome === "PARTIAL" ? " (qisman — yiqilgan qadamlar quyida)" : "") +
      (synthetic ? `; ${synthetic} tasi SINTETIK (mock) natija, real AI emas` : "") + ". " +
      parts.map((p) => `${p.agent}: ${p.summary}`).join(" | ").slice(0, 1500),
    outcome,
    deliverables: parts,
    sources: parts.map((p) => p.task),
    is_test: t.is_test,
  };
}

/** Oylik pullik AI xarajati — budjet nazorati: TEST topshiriqdagi haqiqiy chaqiruvlar ham kiradi (P1-04) */
async function paidThisMonthUsd(admin: Admin, companyId: string): Promise<number> {
  const { data, error } = await admin.rpc("ai_usage_summary", { p_company: companyId, p_from: monthStart() + "T00:00:00+05:00" });
  if (error) throw new GuardError("BUDGET", `Xarajatni hisoblab bo'lmadi — pullik so'rov bloklandi: ${error.message}`);
  return Number((data as { paid_total_usd?: number })?.paid_total_usd ?? 0);
}

/** Ommaviy matn tekshiruvi uchun manbali faktlar: katalog narxlari (bazadan, agentdan emas) */
async function verifiedFacts(admin: Admin, companyId: string): Promise<VerifiedFact[]> {
  const { data } = await admin.from("products").select("id, name, base_price").eq("company_id", companyId).eq("is_active", true).gt("base_price", 0).limit(1000);
  return (data ?? []).map((p) => ({ kind: "price" as const, amount: Number(p.base_price), source: `catalog:products/${p.id}`, label: p.name }));
}

export function promptPackage(t: AiTask) {
  const a = AGENT_BY_CODE[t.agent_code];
  return {
    summary: `${a.name} uchun AI provider tayyor emas — topshiriq bloklandi. Quyidagi tayyor so'rovni qo'lda berish mumkin.`,
    kind: "prompt_package" as const,
    prompt_package: {
      system: a.runtimePrompt,
      user: `Task ID: ${t.code}\nTopshiriq: ${t.title}\n${t.description ?? ""}\nBoss matni: ${String(t.input.text ?? "")}\n` +
        (t.input.previous ? `Oldingi agent natijasi: ${JSON.stringify(t.input.previous).slice(0, 4000)}` : ""),
      instruction_doc: `https://docs.google.com/document/d/${a.driveDocId}`,
    },
  };
}

// ---------------------------------------------------------------------
// Navbat ishlovchisi — vaqt bilan cheklangan (P1-06)
//   deadlineMs: cron maxDuration (60 s) dan kam; har topshiriq oldidan qolgan vaqt tekshiriladi;
//   AI chaqiruvi timeout = min(AI_LLM_TIMEOUT_MS, qolgan vaqt); lease = 120 s (ishlov muddatidan uzun);
//   har yakunlash lease_id bilan — muddati o'tib boshqa ishchiga o'tgan topshiriqni eski ishchi yopolmaydi.
// ---------------------------------------------------------------------
export type QueueOptions = { limit?: number; deadlineMs?: number; leaseSeconds?: number; environment?: string | null };

export async function processQueue(admin: Admin, optsIn: number | QueueOptions = {}): Promise<{ processed: number; results: { code: string; status: string }[]; stoppedEarly: boolean }> {
  const opts: QueueOptions = typeof optsIn === "number" ? { limit: optsIn } : optsIn;
  const startedAt = Date.now();
  const deadlineAt = startedAt + (opts.deadlineMs ?? 50_000);
  const limit = opts.limit ?? 5;
  const env = opts.environment === undefined ? taskEnvironment() : opts.environment;
  const guard = deploymentGuard(process.env);
  const llmTimeout = Number(process.env.AI_LLM_TIMEOUT_MS || 40_000);
  const results: { code: string; status: string }[] = [];
  let stoppedEarly = false;

  await promoteReady(admin);
  while (results.length < limit) {
    if (remainingBudget(deadlineAt) < 8_000) { stoppedEarly = true; break; }
    // Bittadan olinadi: ishlay olmaydigan topshiriqni lease bilan band qilib qo'ymaslik uchun
    const { data: claimed, error } = await admin.rpc("ai_claim_tasks", { p_limit: 1, p_lease_seconds: opts.leaseSeconds ?? 120, p_environment: env });
    if (error) throw new Error(error.message);
    const t = ((claimed ?? []) as AiTask[])[0];
    if (!t) {
      if (await promoteReady(admin)) continue;
      break;
    }
    results.push({ code: t.code, status: await runOne(admin, t, { deadlineAt, llmTimeout, externalAllowed: guard.externalActionsAllowed }) });
  }
  if (results.some((r) => r.status === "DONE")) await promoteReady(admin);
  return { processed: results.length, results, stoppedEarly };
}

async function runOne(admin: Admin, t: AiTask, ctx: { deadlineAt: number; llmTimeout: number; externalAllowed: boolean }): Promise<string> {
  const finish = async (args: Record<string, unknown>) => {
    const { data, error } = await admin.rpc("ai_finish_task", { p_task: t.id, p_actor: `agent:${t.agent_code}`, p_lease: t.lease_id, ...args });
    if (error) throw new Error(error.message);
    return String(data);
  };
  try {
    let output: Record<string, unknown>;
    let provider: ProviderId | "server" = "server";
    if (t.agent_code === "ANALYST") output = await runAnalyst(admin, t);
    else if (t.agent_code === "CEO") output = await runCeoSummary(admin, t);
    else {
      const choice = chooseProvider(process.env, { isTest: t.is_test, externalActionsAllowed: ctx.externalAllowed });
      if (!choice.use) {
        return await finish({ p_ok: false, p_output: { ...promptPackage(t), provider_state: choice.status.state }, p_error: `${choice.status.state}: ${choice.status.reason}`, p_blocked: true, p_error_kind: "CONFIG" });
      }
      provider = choice.use;
      if (provider !== "mock") {
        assertPaidAllowed({ enabled: true, hasKey: true, spentThisMonth: await paidThisMonthUsd(admin, t.company_id), monthlyBudget: choice.status.monthlyUsd, estimate: 0.15 });
      }
      const budget = remainingBudget(ctx.deadlineAt);
      if (budget < 5_000) throw new ProviderError("TIMEOUT", "Ishchi muddati tugadi — keyingi navbatga qoldirildi");
      const pkg = promptPackage(t).prompt_package;
      const r = await complete(provider, choice.status.model, {
        system: pkg.system, user: pkg.user, agentCode: t.agent_code, signal: new AbortController().signal,
        timeoutMs: Math.min(ctx.llmTimeout, budget),
        simulate: t.is_test && MOCK_SIMULATIONS.includes(t.input.mock_simulate as MockSimulation) ? (t.input.mock_simulate as MockSimulation) : undefined,
      });
      await admin.rpc("_ai_log", { p_company: t.company_id, p_task: t.id, p_actor: `agent:${t.agent_code}`, p_action: "llm.call",
        p_details: { usd: r.usd, model: r.model, provider: r.provider, synthetic: r.synthetic } });
      output = { ...r.output, provider: r.provider, synthetic: r.synthetic };
    }
    let status = await finish({ p_ok: true, p_output: { ...output, is_test: t.is_test } });
    // CEO sifat nazorati — kontekst va manbali faktlar bilan (P1-01)
    const qc = review(t.agent_code, { ...output, is_test: t.is_test }, (t.input.approved_facts as string[] | undefined) ?? [], {
      kind: String(t.input.kind ?? ""), facts: provider === "server" ? [] : await verifiedFacts(admin, t.company_id), taskIsTest: t.is_test,
    });
    const { data: st2, error: re } = await admin.rpc("ai_review_task", { p_task: t.id, p_pass: qc.pass, p_note: qc.issues.join("; ") || null, p_retryable: qc.retryable });
    if (re) throw new Error(re.message);
    status = String(st2);
    return status;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const kind = e instanceof GuardError ? "GUARD" : e instanceof ProviderError ? e.kind : "TRANSIENT";
    try {
      return await finish({ p_ok: false, p_error: msg.slice(0, 1000), p_blocked: kind === "GUARD", p_error_kind: kind });
    } catch (fe) {
      // Lease boshqa ishchiga o'tgan yoki topshiriq bekor qilingan — natija yozilmaydi (to'g'ri xatti-harakat)
      return `REJECTED: ${fe instanceof Error ? fe.message : String(fe)}`.slice(0, 200);
    }
  }
}
