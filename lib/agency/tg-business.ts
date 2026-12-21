// Telegram biznes buyruqlari: /profit /finance /debts /sales /leads /orders /marketing.
// Faqat REAL ma'lumot (is_test=false). Raqamlar bazadagi yagona agregatlardan (cash_totals, crm_period_metrics,
// debtors) — qo'lda hisoblanmaydi, taxmin qilinmaydi. Ma'lumot yo'q bo'lsa — "Ma'lumot yo'q".
import type { SupabaseClient } from "@supabase/supabase-js";
import { namedPeriod, periodFromWord } from "../period.ts";

export const BUSINESS_COMMANDS = ["/profit", "/finance", "/debts", "/sales", "/leads", "/orders", "/marketing"] as const;

export const BUSINESS_MENU = `/profit [bugun|kecha|7|30|oy|o'tgan|yil] — kassa natijasi
/finance [davr] — kassa: to'lov usullari bo'yicha
/debts — mijozlar qarzi (top 10)
/sales [davr] — sotuv: buyurtmalar, summa, o'rtacha chek
/leads [davr] — lidlar va manbalar
/orders — ochiq buyurtmalar holati
/marketing — kontent fabrikasi va agentlar holati`;

const h = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const som = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v).toLocaleString("ru-RU").replace(/[\u00a0\u202f]/g, " ") + " so'm" : "Ma'lumot yo'q";
};
const pct = (a: number, b: number) => (b > 0 ? ((a / b) * 100).toFixed(1) + "%" : "N/A");

type Cash = { received: number; refunds: number; out: number; net: number; count: number; by_method: Record<string, { in: number; out: number }> };
type Crm = { leads: number; won: number; orders: number; orders_value: number; by_source: { source: string; leads: number; won: number }[]; cash: Cash };

const METHOD: Record<string, string> = { cash: "Naqd", card: "Karta", transfer: "O'tkazma" };
const STATUS: Record<string, string> = {
  confirmed: "Narx kelishildi", advance_paid: "Avans olindi", sent_to_factory: "Zavodga yuborildi", in_production: "Ishlab chiqarishda",
  quality_check: "Sifat nazorati", ready: "Tayyor", delivering: "Yo'lda", installing: "O'rnatilmoqda", delivered: "Topshirildi", closed: "Yopildi",
};

export function fmtProfit(label: string, from: string, to: string, c: Cash): string {
  return `<b>Kassa natijasi — ${label}</b> (${from} – ${to})
• Tushum: ${som(c.received)}
• Qaytarishlar: ${som(c.refunds)}
• Chiqim: ${som(c.out)}
• <b>Sof (kassa bo'yicha): ${som(c.net)}</b>
<i>Naqd pul asosida (kassa harakati). Tannarx/hisoblangan foyda — /pul sahifasida. Faqat REAL to'lovlar.</i>`;
}

export function fmtFinance(label: string, c: Cash): string {
  const rows = Object.entries(c.by_method ?? {}).map(([m, v]) => `• ${METHOD[m] ?? h(m)}: +${som(v.in)} / −${som(v.out)}`);
  return `<b>Kassa — ${label}</b>\n${rows.length ? rows.join("\n") : "Bu davrda to'lov yo'q"}\nJami: ${c.count} ta yozuv, sof ${som(c.net)}`;
}

export function fmtSales(label: string, k: Crm): string {
  return `<b>Sotuv — ${label}</b>
• Buyurtmalar: ${k.orders}
• Summa: ${som(k.orders_value)}
• O'rtacha chek: ${k.orders > 0 ? som(k.orders_value / k.orders) : "N/A"}
• Kassaga tushum: ${som(k.cash?.received)}`;
}

export function fmtLeads(label: string, k: Crm): string {
  const src = (k.by_source ?? []).slice(0, 8).map((s) => `• ${h(s.source)}: ${s.leads} (sotuv ${s.won})`);
  return `<b>Lidlar — ${label}</b>
• Jami: ${k.leads}, sotuvga aylangan: ${k.won} (${pct(k.won, k.leads)})
${src.length ? src.join("\n") : "Manba bo'yicha ma'lumot yo'q"}
• CPL / CAC: N/A — reklama xarajati kiritilmagan`;
}

export function fmtDebts(rows: { number: number | string; customer_name: string; customer_debt: number }[]): string {
  if (!rows.length) return "<b>Qarzdorlar</b>\nQarz yo'q ✅";
  const total = rows.reduce((s, r) => s + Number(r.customer_debt), 0);
  return `<b>Qarzdorlar (top ${rows.length})</b>\n${rows.map((r) => `• #${r.number} ${h(r.customer_name)} — ${som(r.customer_debt)}`).join("\n")}\nKo'rsatilganlar jami: ${som(total)}`;
}

export function fmtOrders(counts: Record<string, number>, overdue: number): string {
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([s, n]) => `• ${STATUS[s] ?? h(s)}: ${n}`);
  return `<b>Ochiq buyurtmalar</b>\n${rows.length ? rows.join("\n") : "Ochiq buyurtma yo'q"}\n• Muddati o'tgan: ${overdue}`;
}

export function fmtMarketing(stages: Record<string, number>, tasks: Record<string, number>): string {
  const st = (k: string) => stages[k] ?? 0;
  const total = Object.values(stages).reduce((a, b) => a + b, 0);
  return `<b>Marketing</b>
• Kontent (real): ${total} ta — tayyorlanmoqda ${total - st("QC") - st("APPROVAL") - st("READY") - st("ANALYTICS")}, QC ${st("QC")}, Boss tasdig'ida ${st("APPROVAL")}, nashrga tayyor ${st("READY")}, analitika ${st("ANALYTICS")}
• AI topshiriqlar: bajarilmoqda ${(tasks.READY ?? 0) + (tasks.IN_PROGRESS ?? 0) + (tasks.REVIEW ?? 0)}, tasdiqda ${tasks.APPROVAL ?? 0}, bajarildi ${tasks.DONE ?? 0}, xato/blok ${(tasks.FAILED ?? 0) + (tasks.BLOCKED ?? 0)}
• Reklama sarfi: 0 so'm (ijrochi ulanmagan, Boss tasdig'isiz yoqilmaydi)`;
}

const count = (rows: { k: string }[] | null) => (rows ?? []).reduce<Record<string, number>>((a, r) => ((a[r.k] = (a[r.k] ?? 0) + 1), a), {});

/** Matn javobi; buyruq bu modulga tegishli bo'lmasa — null */
export async function businessCommand(admin: SupabaseClient, cid: string, cmd: string, arg: string): Promise<string | null> {
  if (!(BUSINESS_COMMANDS as readonly string[]).includes(cmd)) return null;
  const p = namedPeriod(periodFromWord(arg.split(/\s+/)[0]));
  const fail = (e: { message: string }) => `❌ Ma'lumot olinmadi: ${h(e.message)}`;
  switch (cmd) {
    case "/profit":
    case "/finance": {
      const { data, error } = await admin.rpc("cash_totals", { p_company: cid, p_from: p.from, p_to: p.to, p_test: false });
      if (error) return fail(error);
      return cmd === "/profit" ? fmtProfit(p.label, p.from, p.to, data as Cash) : fmtFinance(`${p.label} (${p.from} – ${p.to})`, data as Cash);
    }
    case "/sales":
    case "/leads": {
      const { data, error } = await admin.rpc("crm_period_metrics", { p_company: cid, p_from: p.from, p_to: p.to, p_test: false });
      if (error) return fail(error);
      return cmd === "/sales" ? fmtSales(`${p.label} (${p.from} – ${p.to})`, data as Crm) : fmtLeads(`${p.label} (${p.from} – ${p.to})`, data as Crm);
    }
    case "/debts": {
      const { data, error } = await admin.from("debtors").select("number, customer_name, customer_debt")
        .eq("company_id", cid).order("customer_debt", { ascending: false }).limit(10);
      if (error) return fail(error);
      return fmtDebts((data ?? []) as { number: number; customer_name: string; customer_debt: number }[]);
    }
    case "/orders": {
      const { data, error } = await admin.from("orders").select("status, deadline")
        .eq("company_id", cid).eq("is_test", false).not("status", "in", "(draft,cancelled,delivered,closed)").limit(5000);
      if (error) return fail(error);
      const today = p.to;
      const rows = (data ?? []) as { status: string; deadline: string | null }[];
      return fmtOrders(count(rows.map((r) => ({ k: r.status }))), rows.filter((r) => r.deadline && r.deadline.slice(0, 10) < today).length);
    }
    case "/marketing": {
      const [c, t] = await Promise.all([
        admin.from("content_items").select("stage").eq("company_id", cid).eq("is_test", false).limit(5000),
        admin.from("ai_tasks").select("status").eq("company_id", cid).eq("is_test", false).limit(5000),
      ]);
      if (t.error) return fail(t.error);
      const stages = c.error ? {} : count((c.data ?? []).map((r) => ({ k: r.stage as string })));
      return fmtMarketing(stages, count((t.data ?? []).map((r) => ({ k: r.status as string })))) + (c.error ? "\n⚠️ Kontent fabrikasi jadvali hali yo'q (0045)" : "");
    }
  }
  return null;
}
