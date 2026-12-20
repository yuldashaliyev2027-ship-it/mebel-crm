"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import type { PaymentDirection, PaymentKind, PaymentMethod } from "@/lib/money";
import { kickDispatch } from "@/lib/telegram";
import { parseSum } from "@/lib/leads";

const METHODS: PaymentMethod[] = ["cash", "card", "transfer"];

export type PaymentInput = {
  orderId: string | null;
  direction: PaymentDirection;
  kind: PaymentKind;
  amount: number;
  method: PaymentMethod;
  note?: string | null;
  /** "YYYY-MM-DD" — o'tgan sanadagi to'lovni kiritish uchun; bo'sh bo'lsa hozir */
  paidOn?: string | null;
  /** Bo'sh bo'lsa — usulga mos asosiy hisob (bazada) */
  accountId?: string | null;
  /** Faqat xarajatga; bo'sh bo'lsa — "Boshqa" */
  categoryId?: string | null;
};

export async function addPayment(input: PaymentInput): Promise<{ error?: string }> {
  const { company, member } = await requirePerm("money.edit");
  if (!(input.amount > 0)) return { error: "Summani kiriting" };
  if (!METHODS.includes(input.method)) return { error: "To'lov usulini tanlang" };
  if (input.direction === "out" && !can(member, "costs.view")) {
    return { error: "Chiqim kiritishga ruxsat yo'q" };
  }
  if (input.paidOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn)) return { error: "Sana noto'g'ri" };

  const supabase = await createClient();
  kickDispatch();
  const { error } = await supabase.from("payments").insert({
    company_id: company.id,
    order_id: input.orderId,
    direction: input.direction,
    kind: input.kind,
    amount: Math.round(input.amount),
    method: input.method,
    note: input.note?.trim() || null,
    paid_at: input.paidOn ? new Date(`${input.paidOn}T12:00:00+05:00`).toISOString() : undefined,
    created_by: member.id,
    account_id: input.accountId || undefined,
    category_id: input.categoryId || undefined,
  });
  if (error) return { error: error.message };

  if (input.orderId) revalidatePath(`/buyurtmalar/${input.orderId}`);
  revalidatePath("/pul");
  revalidatePath("/");
  return {};
}

export async function voidPayment(paymentId: string, reason: string, orderId?: string | null): Promise<{ error?: string }> {
  await requirePerm("money.edit");
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_payment", { p_payment: paymentId, p_reason: reason });
  if (error) return { error: error.message };
  if (orderId) revalidatePath(`/buyurtmalar/${orderId}`);
  revalidatePath("/pul");
  return {};
}

// ---------------------------------------------------------------------
// 3-bosqich: hisoblar, o'tkazma, budjet, kategoriyalar
// ---------------------------------------------------------------------
export type FinState = { error?: string; ok?: string };
const ACCOUNT_KINDS = ["cash", "card", "bank"];

function revalidateMoney() {
  revalidatePath("/pul");
}

export async function saveAccount(accountId: string | null, _: FinState, formData: FormData): Promise<FinState> {
  const { company, member } = await requirePerm("money.edit");
  if (!can(member, "costs.view")) return { error: "Ruxsat yo'q" };
  const name = String(formData.get("name") ?? "").trim();
  const kind = String(formData.get("kind") ?? "");
  if (name.length < 2) return { error: "Hisob nomini kiriting" };
  const opening = parseSum(String(formData.get("opening_balance") ?? "")) ?? 0;
  const row: Record<string, unknown> = { name, opening_balance: opening };
  if (formData.has("is_active")) row.is_active = formData.getAll("is_active").includes("on");
  const supabase = await createClient();
  let error;
  if (accountId) {
    ({ error } = await supabase.from("money_accounts").update(row).eq("id", accountId));
  } else {
    if (!ACCOUNT_KINDS.includes(kind)) return { error: "Turini tanlang" };
    ({ error } = await supabase.from("money_accounts").insert({ ...row, kind, company_id: company.id, sort: 5 }));
  }
  if (error) return { error: error.message.includes("money_accounts_company_id_name_key") ? "Bunday nomli hisob bor" : error.message };
  revalidateMoney();
  return { ok: "Saqlandi" };
}

export async function addTransfer(_: FinState, formData: FormData): Promise<FinState> {
  const { company, member } = await requirePerm("money.edit");
  if (!can(member, "costs.view")) return { error: "Ruxsat yo'q" };
  const from = String(formData.get("from") ?? "");
  const to = String(formData.get("to") ?? "");
  const amount = parseSum(String(formData.get("amount") ?? ""));
  const day = String(formData.get("day") ?? "");
  if (!from || !to) return { error: "Hisoblarni tanlang" };
  if (from === to) return { error: "Boshqa hisobni tanlang" };
  if (!amount || amount <= 0) return { error: "Summani kiriting" };
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Sana noto'g'ri" };
  const supabase = await createClient();
  const { error } = await supabase.from("account_transfers").insert({
    company_id: company.id,
    from_account: from,
    to_account: to,
    amount,
    note: String(formData.get("note") ?? "").trim() || null,
    transferred_at: day ? new Date(`${day}T12:00:00+05:00`).toISOString() : undefined,
    created_by: member.id,
  });
  if (error) return { error: error.message };
  revalidateMoney();
  return { ok: "O'tkazildi" };
}

export async function voidTransfer(transferId: string, reason: string): Promise<{ error?: string }> {
  await requirePerm("money.edit");
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_transfer", { p_transfer: transferId, p_reason: reason });
  if (error) return { error: error.message };
  revalidateMoney();
  return {};
}

export async function saveBudget(month: string, _: FinState, formData: FormData): Promise<FinState> {
  const { company, member } = await requirePerm("money.edit");
  if (!can(member, "costs.view")) return { error: "Ruxsat yo'q" };
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { error: "Oy noto'g'ri" };
  const supabase = await createClient();
  const upserts: { company_id: string; month: string; category_id: string; amount: number }[] = [];
  const deletes: string[] = [];
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("b_")) continue;
    const categoryId = k.slice(2);
    const amount = parseSum(String(v));
    if (amount === null || String(v).trim() === "") deletes.push(categoryId);
    else upserts.push({ company_id: company.id, month, category_id: categoryId, amount });
  }
  if (upserts.length) {
    const { error } = await supabase.from("budgets").upsert(upserts);
    if (error) return { error: error.message };
  }
  if (deletes.length) {
    const { error } = await supabase.from("budgets").delete().eq("month", month).in("category_id", deletes);
    if (error) return { error: error.message };
  }
  revalidateMoney();
  return { ok: "Budjet saqlandi" };
}

export async function addCategory(_: FinState, formData: FormData): Promise<FinState> {
  const { company, member } = await requirePerm("money.edit");
  if (!can(member, "costs.view")) return { error: "Ruxsat yo'q" };
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Nomini kiriting" };
  const supabase = await createClient();
  const { error } = await supabase.from("expense_categories").insert({ company_id: company.id, name, sort: 50 });
  if (error) return { error: error.message.includes("expense_categories_company_id_name_key") ? "Bunday kategoriya bor" : error.message };
  revalidateMoney();
  return { ok: "Qo'shildi" };
}
