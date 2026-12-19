"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import type { PaymentDirection, PaymentKind, PaymentMethod } from "@/lib/money";
import { kickDispatch } from "@/lib/telegram";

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
