import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AGENT_BY_CODE, type AgentCode } from "./agents.ts";
import { plan, review, type CommandKind } from "./ceo.ts";
import { buildReport, fmtKpi, rowFromSheet, type KpiResult } from "./kpi.ts";
import { idempotencyKey, tashkentDate } from "./ids.ts";
import { llmStatus, runAgentLlm } from "./llm.ts";
import { readRange, sheetsStatus } from "./sheets.ts";
import { GuardError } from "./guard.ts";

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
  error_log: string | null;
  created_at: string;
  updated_at: string;
};

// ---------------------------------------------------------------------
// Boss → CEO: topshiriq yaratish (rejalash + taqsimlash)
// ---------------------------------------------------------------------
export async function createFromCommand(
  admin: Admin,
  opts: { companyId: string; kind: CommandKind; text: string; actor: string; isTest?: boolean },
): Promise<{ parent: AiTask; children: AiTask[]; duplicate: boolean }> {
  const p = plan(opts.kind, opts.text);
  const key = idempotencyKey(opts.actor, p.kind, p.goal, tashkentDate());

  const { data: existing } = await admin
    .from("ai_tasks").select("*").eq("company_id", opts.companyId).eq("idempotency_key", key).maybeSingle<AiTask>();
  if (existing) {
    const { data: kids } = await admin.from("ai_tasks").select("*").eq("parent_id", existing.id).order("created_at");
    return { parent: existing, children: (kids ?? []) as AiTask[], duplicate: true };
  }

  const { data: parent, error } = await admin
    .from("ai_tasks")
    .insert({
      company_id: opts.companyId,
      agent_code: "CEO",
      title: `Boss topshirig'i: ${p.goal}`.slice(0, 200),
      description: `CEO rejasi: ${p.steps.map((s) => `${s.step}) ${AGENT_BY_CODE[s.agent].name}`).join(" → ")}`,
      input: { kind: p.kind, text: opts.text, plan: p },
      status: "BACKLOG",
      priority: p.steps.some((s) => s.priority === "P0") ? "P0" : "P1",
      kpi: p.steps.map((s) => s.kpi).join("; ").slice(0, 500),
      idempotency_key: key,
      is_test: !!opts.isTest,
      created_by: opts.actor.startsWith("tg:") ? "telegram" : "boss",
    })
    .select("*")
    .single<AiTask>();
  if (error || !parent) {
    // Parallel so'rov bir vaqtda yaratgan bo'lsa — takror
    if (error?.code === "23505") return createFromCommand(admin, opts);
    throw new Error(error?.message ?? "Topshiriq yaratilmadi");
  }

  const ids = new Map<number, string>();
  const children: AiTask[] = [];
  for (const s of p.steps) {
    const deps = s.dependsOn.map((n) => ids.get(n)).filter(Boolean) as string[];
    const { data: child, error: e2 } = await admin
      .from("ai_tasks")
      .insert({
        company_id: opts.companyId,
        parent_id: parent.id,
        agent_code: s.agent,
        title: s.title.slice(0, 200),
        description: s.description,
        input: { text: opts.text, step: s.step, depends_on: deps },
        status: deps.length ? "BACKLOG" : "READY",
        priority: s.priority,
        kpi: s.kpi,
        approval_required: s.approvalRequired,
        is_test: !!opts.isTest,
        created_by: "ceo",
      })
      .select("*")
      .single<AiTask>();
    if (e2 || !child) throw new Error(e2?.message ?? "Kichik topshiriq yaratilmadi");
    ids.set(s.step, child.id);
    children.push(child);
  }
  return { parent, children, duplicate: false };
}

// ---------------------------------------------------------------------
// Bog'liqliklar: oldingi qadam DONE bo'lsa keyingisi READY; hammasi DONE bo'lsa CEO yakuni READY
// ---------------------------------------------------------------------
export async function promoteReady(admin: Admin, companyId?: string): Promise<number> {
  let q = admin.from("ai_tasks").select("id, company_id, parent_id, agent_code, input, status").eq("status", "BACKLOG").limit(200);
  if (companyId) q = q.eq("company_id", companyId);
  const { data: backlog } = await q;
  let promoted = 0;
  for (const t of (backlog ?? []) as Pick<AiTask, "id" | "company_id" | "parent_id" | "agent_code" | "input" | "status">[]) {
    if (t.agent_code === "CEO") {
      const { data: kids } = await admin.from("ai_tasks").select("status").eq("parent_id", t.id);
      if (!kids?.length || kids.some((k) => k.status !== "DONE")) continue;
    } else {
      const deps = (t.input?.depends_on as string[] | undefined) ?? [];
      if (!deps.length) continue;
      const { data: depRows } = await admin.from("ai_tasks").select("id, status, output").in("id", deps);
      if (!depRows || depRows.length !== deps.length || depRows.some((d) => d.status !== "DONE")) continue;
      // Oldingi agent natijasi keyingisiga uzatiladi (handoff)
      const previous = depRows.map((d) => d.output);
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
const WON = new Set(["won", "converted"]);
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

export async function crmMetrics(admin: Admin, companyId: string, from: string, to: string): Promise<CrmMetrics> {
  const toExcl = new Date(new Date(to + "T00:00:00+05:00").getTime() + 86_400_000).toISOString();
  const fromTs = new Date(from + "T00:00:00+05:00").toISOString();

  const [{ data: leads, error: e1 }, { data: orders, error: e2 }, { data: pays, error: e3 }] = await Promise.all([
    admin.from("leads").select("source, stage").eq("company_id", companyId).eq("is_test", false).gte("created_at", fromTs).lt("created_at", toExcl).limit(10000),
    admin.from("orders").select("sale_total, discount, status").eq("company_id", companyId).eq("is_test", false).gte("created_at", fromTs).lt("created_at", toExcl).not("status", "in", "(draft,cancelled)").limit(10000),
    admin.from("payments").select("direction, kind, amount, voided_at").eq("company_id", companyId).gte("paid_at", fromTs).lt("paid_at", toExcl).limit(20000),
  ]);
  if (e1 || e2) throw new Error(`CRM o'qilmadi: ${(e1 ?? e2)?.message}`);
  if (e3) throw new Error(`To'lovlar o'qilmadi: ${e3.message}`);
  // Bekor qilingan (voided) to'lovlar hisobga kirmaydi
  const payRows = ((pays ?? []) as { direction: string; kind: string; amount: number; voided_at: string | null }[]).filter((p) => !p.voided_at);

  const L = (leads ?? []) as { source: string; stage: string }[];
  const by = new Map<string, { leads: number; won: number }>();
  for (const l of L) {
    const b = by.get(l.source) ?? { leads: 0, won: 0 };
    b.leads++;
    if (WON.has(l.stage)) b.won++;
    by.set(l.source, b);
  }
  const wonLeads = L.filter((l) => WON.has(l.stage)).length;
  const O = (orders ?? []) as { sale_total: number; discount: number }[];
  const ordersValue = O.reduce((s, o) => s + Number(o.sale_total) - Number(o.discount || 0), 0);
  const cashIn = payRows.filter((p) => p.direction === "in").reduce((s, p) => s + Number(p.amount), 0);
  const refunds = payRows.filter((p) => p.direction === "out" && p.kind === "refund").reduce((s, p) => s + Number(p.amount), 0);
  const cashOut = payRows.filter((p) => p.direction === "out").reduce((s, p) => s + Number(p.amount), 0);

  return {
    period: { from, to },
    leads: L.length,
    wonLeads,
    leadConversion: L.length ? wonLeads / L.length : null,
    bySource: [...by.entries()]
      .map(([source, b]) => ({ source: SOURCE_LABEL[source] ?? source, leads: b.leads, won: b.won, conversion: b.leads ? b.won / b.leads : null }))
      .sort((a, b) => b.leads - a.leads),
    orders: O.length,
    ordersValue,
    avgOrderValue: O.length ? ordersValue / O.length : null,
    cashIn,
    refunds,
    cashOut,
    cashNet: cashIn - cashOut,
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
      is_test: /_TEST_ONLY/.test(range),
    };
  }
  const from = String(t.input.from ?? monthStart());
  const to = String(t.input.to ?? tashkentDate());
  const m = await crmMetrics(admin, t.company_id, from, to);
  const missing = ["Reklama xarajati (Meta/Google Ads ulanmagan, CRM'da alohida yuritilmaydi) — CPL, CAC, ROAS: N/A"];
  if (m.leads === 0) missing.push("Davrda lid yo'q — konversiya N/A");
  const summary =
    `${from} – ${to}: ${m.leads} ta lid, ${m.wonLeads} tasi sotuvga aylangan` +
    (m.leadConversion !== null ? ` (${(m.leadConversion * 100).toFixed(1)}%)` : "") +
    `; ${m.orders} ta buyurtma, kassaga ${Math.round(m.cashIn).toLocaleString("ru-RU")} so'm tushgan.`;
  return {
    summary,
    data_status: m.leads || m.orders ? "VERIFIED" : "MISSING",
    metrics: m,
    missing_data: missing,
    sources: ["Supabase CRM: leads, orders, payments (is_test=false)"],
    is_test: false,
  };
}

async function runCeoSummary(admin: Admin, t: AiTask): Promise<Record<string, unknown>> {
  const { data: kids } = await admin.from("ai_tasks").select("code, agent_code, title, output, status").eq("parent_id", t.id).order("created_at");
  const parts = (kids ?? []).map((k) => ({
    task: k.code,
    agent: AGENT_BY_CODE[k.agent_code as AgentCode]?.name ?? k.agent_code,
    status: k.status,
    summary: (k.output as { summary?: string } | null)?.summary ?? "",
  }));
  return {
    summary: `Boss topshirig'i bajarildi: ${parts.length} ta qadam. ` + parts.map((p) => `${p.agent}: ${p.summary}`).join(" | ").slice(0, 1500),
    deliverables: parts,
    sources: parts.map((p) => p.task),
  };
}

async function spentThisMonthUsd(admin: Admin, companyId: string): Promise<number> {
  const { data } = await admin.from("ai_audit_log").select("details").eq("company_id", companyId).eq("action", "llm.call").gte("created_at", monthStart() + "T00:00:00+05:00");
  return (data ?? []).reduce((s, r) => s + Number((r.details as { usd?: number })?.usd ?? 0), 0);
}

function promptPackage(t: AiTask) {
  const a = AGENT_BY_CODE[t.agent_code];
  return {
    summary: `${a.name} uchun LLM ulanmagan — topshiriq bloklandi. Quyidagi tayyor so'rovni ChatGPT/Claude'ga qo'lda berish mumkin.`,
    prompt_package: {
      system: a.runtimePrompt,
      user: `Task ID: ${t.code}\nTopshiriq: ${t.title}\n${t.description ?? ""}\nBoss matni: ${String(t.input.text ?? "")}\n` +
        (t.input.previous ? `Oldingi agent natijasi: ${JSON.stringify(t.input.previous).slice(0, 4000)}` : ""),
      instruction_doc: `https://docs.google.com/document/d/${a.driveDocId}`,
    },
  };
}

// ---------------------------------------------------------------------
// Navbat ishlovchisi
// ---------------------------------------------------------------------
export async function processQueue(admin: Admin, limit = 5): Promise<{ processed: number; results: { code: string; status: string }[] }> {
  await promoteReady(admin);
  const { data: claimed, error } = await admin.rpc("ai_claim_tasks", { p_limit: limit });
  if (error) throw new Error(error.message);
  const results: { code: string; status: string }[] = [];

  for (const t of (claimed ?? []) as AiTask[]) {
    const agent = AGENT_BY_CODE[t.agent_code];
    let status = "";
    try {
      let output: Record<string, unknown>;
      if (t.agent_code === "ANALYST") output = await runAnalyst(admin, t);
      else if (t.agent_code === "CEO") output = await runCeoSummary(admin, t);
      else if (!llmStatus().ready) {
        const { data } = await admin.rpc("ai_finish_task", {
          p_task: t.id, p_ok: false, p_output: promptPackage(t),
          p_error: "LLM ulanmagan: ANTHROPIC_API_KEY, AI_LLM_ENABLED=true va AI_LLM_MONTHLY_USD kerak (Boss tasdig'i)",
          p_blocked: true, p_actor: `agent:${t.agent_code}`,
        });
        results.push({ code: t.code, status: String(data) });
        continue;
      } else {
        const r = await runAgentLlm(agent, promptPackage(t).prompt_package.user, await spentThisMonthUsd(admin, t.company_id));
        await admin.rpc("_ai_log", { p_company: t.company_id, p_task: t.id, p_actor: `agent:${t.agent_code}`, p_action: "llm.call", p_details: { usd: r.usd, model: r.model } });
        output = r.output;
      }
      const { data: st, error: fe } = await admin.rpc("ai_finish_task", { p_task: t.id, p_ok: true, p_output: output, p_actor: `agent:${t.agent_code}` });
      if (fe) throw new Error(fe.message);
      status = String(st);
      // CEO sifat nazorati
      const qc = review(t.agent_code, output, (t.input.approved_facts as string[] | undefined) ?? []);
      const { data: st2 } = await admin.rpc("ai_review_task", { p_task: t.id, p_pass: qc.pass, p_note: qc.issues.join("; ") || null });
      status = String(st2);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const blocked = e instanceof GuardError;
      const { data } = await admin.rpc("ai_finish_task", { p_task: t.id, p_ok: false, p_error: msg.slice(0, 1000), p_blocked: blocked, p_actor: `agent:${t.agent_code}` });
      status = String(data ?? "ERROR");
    }
    results.push({ code: t.code, status });
  }
  if (results.some((r) => r.status === "DONE")) await promoteReady(admin);
  return { processed: results.length, results };
}
