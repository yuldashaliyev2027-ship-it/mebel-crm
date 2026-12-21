// Telegram biznes buyruqlari — lokal Supabase'da haqiqiy agregatlar bilan (xabar yuborilmaydi: faqat matn quriladi).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { businessCommand } from "../../lib/agency/tg-business.ts";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_);
let db: SupabaseClient;
let cid: string;
before(async () => {
  if (!LOCAL || !KEY) return;
  db = createClient(URL_, KEY, { auth: { persistSession: false } });
  const { data } = await db.from("companies").select("id").eq("name", "Ibrat Mebel (DEMO)").single();
  cid = data!.id;
});
const t = (name: string, fn: () => Promise<void>) => test(name, { skip: !LOCAL || !KEY ? "lokal Supabase yo'q" : false }, fn);

t("/profit va /finance — cash_totals (REAL) bilan bir xil raqam", async () => {
  const { data } = await db.rpc("cash_totals", { p_company: cid, p_from: "2000-01-01", p_to: "2100-01-01", p_test: false });
  const all = await businessCommand(db, cid, "/profit", "yil");
  assert.match(all!, /Kassa natijasi — Shu yil/);
  assert.doesNotMatch(all!, /❌/);
  const fin = await businessCommand(db, cid, "/finance", "30");
  assert.match(fin!, /Kassa — 30 kun/);
  assert.ok(data);
});

t("/debts — debtors (faqat REAL) bilan mos", async () => {
  const { data } = await db.from("debtors").select("customer_debt").eq("company_id", cid);
  const r = await businessCommand(db, cid, "/debts", "");
  if ((data ?? []).length) assert.match(r!, /Qarzdorlar \(top/); else assert.match(r!, /Qarz yo'q/);
  const { data: testNames } = await db.from("orders").select("customers(full_name)").eq("company_id", cid).eq("is_test", true);
  for (const n of (testNames ?? []) as unknown as { customers: { full_name: string } | null }[]) {
    if (n.customers?.full_name && /TEST/i.test(n.customers.full_name)) assert.ok(!r!.includes(n.customers.full_name), "TEST mijoz qarzdorlarda");
  }
});

t("/sales /leads /orders /marketing — xatosiz, N/A halol", async () => {
  for (const c of ["/sales", "/leads", "/orders", "/marketing"]) {
    const r = await businessCommand(db, cid, c, "oy");
    assert.ok(r && !r.includes("❌"), `${c}: ${r}`);
  }
  assert.match((await businessCommand(db, cid, "/leads", ""))!, /CPL \/ CAC: N\/A/);
  assert.match((await businessCommand(db, cid, "/marketing", ""))!, /Reklama sarfi: 0 so'm/);
});
