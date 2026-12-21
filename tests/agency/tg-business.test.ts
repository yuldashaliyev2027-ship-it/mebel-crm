import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtProfit, fmtFinance, fmtSales, fmtLeads, fmtDebts, fmtOrders, fmtMarketing, som, businessCommand } from "../../lib/agency/tg-business.ts";

const cash = { received: 5_000_000, refunds: 200_000, out: 1_000_000, net: 3_800_000, count: 4, by_method: { cash: { in: 3_000_000, out: 1_000_000 }, card: { in: 2_000_000, out: 200_000 } } };

test("Formatlash: aniq raqamlar, N/A — soxta qiymat yo'q", () => {
  assert.equal(som(1234567), "1 234 567 so'm");
  assert.equal(som(NaN), "Ma'lumot yo'q");
  const p = fmtProfit("Shu oy", "2026-12-01", "2026-12-21", cash);
  assert.match(p, /Tushum: 5 000 000 so'm/);
  assert.match(p, /Sof \(kassa bo'yicha\): 3 800 000 so'm/);
  assert.match(fmtFinance("Oy", cash), /Naqd: \+3 000 000 so'm/);
  assert.match(fmtSales("Oy", { leads: 0, won: 0, orders: 0, orders_value: 0, by_source: [], cash }), /O'rtacha chek: N\/A/);
  assert.match(fmtSales("Oy", { leads: 0, won: 0, orders: 2, orders_value: 9_000_000, by_source: [], cash }), /O'rtacha chek: 4 500 000 so'm/);
  const l = fmtLeads("Oy", { leads: 4, won: 1, orders: 0, orders_value: 0, by_source: [{ source: "instagram", leads: 4, won: 1 }], cash });
  assert.match(l, /25\.0%/);
  assert.match(l, /CPL \/ CAC: N\/A/);
  assert.match(fmtDebts([]), /Qarz yo'q/);
  assert.match(fmtDebts([{ number: 7, customer_name: "A<b>", customer_debt: 100 }]), /#7 A&lt;b&gt; — 100 so'm/);
  assert.match(fmtOrders({ in_production: 2, ready: 1 }, 1), /Ishlab chiqarishda: 2[\s\S]*Muddati o'tgan: 1/);
  assert.match(fmtMarketing({ COPY: 2, APPROVAL: 1, READY: 1 }, { DONE: 3 }), /Kontent \(real\): 4 ta — tayyorlanmoqda 2, QC 0, Boss tasdig'ida 1, nashrga tayyor 1/);
});

test("Buyruqlar faqat REAL ma'lumot so'raydi (p_test=false / is_test=false)", async () => {
  const calls: unknown[] = [];
  const q: Record<string, unknown> = {};
  const chain = new Proxy(q, { get: (_t, k) => (k === "then" ? (r: (v: unknown) => void) => r({ data: [], error: null }) : (...a: unknown[]) => { calls.push([k, ...a]); return chain; }) });
  const admin = {
    rpc: async (fn: string, args: Record<string, unknown>) => { calls.push([fn, args]); return { data: { ...cash, leads: 0, won: 0, orders: 0, orders_value: 0, by_source: [], cash }, error: null }; },
    from: (t: string) => { calls.push(["from", t]); return chain; },
  } as never;
  for (const c of ["/profit", "/finance", "/sales", "/leads"]) {
    calls.length = 0;
    assert.ok(await businessCommand(admin, "c1", c, "7"));
    const rpc = calls[0] as [string, Record<string, unknown>];
    assert.equal(rpc[1].p_test, false, c);
    assert.equal(rpc[1].p_company, "c1");
  }
  for (const c of ["/orders", "/marketing"]) {
    calls.length = 0;
    await businessCommand(admin, "c1", c, "");
    assert.ok(calls.some((x) => JSON.stringify(x) === JSON.stringify(["eq", "is_test", false])), c);
  }
  assert.equal(await businessCommand(admin, "c1", "/nimadir", ""), null);
});
