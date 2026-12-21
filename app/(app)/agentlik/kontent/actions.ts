"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import {
  STAGE_FIELD, STAGE_LABEL, PLATFORMS, FORMATS, nextStage, qcContent, catalogFacts, templateDraft, planDates, defaultFormat,
  type Stage, type Platform, type Format,
} from "@/lib/agency/content";
import type { VerifiedFact } from "@/lib/agency/qc";

const BASE = "/agentlik/kontent";
function back(path: string, msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}xabar=${encodeURIComponent(msg)}`);
}
const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

type Item = { id: string; company_id: string; product_id: string | null; platform: Platform; format: Format; stage: Stage;
  data: Record<string, unknown>; is_test: boolean; planned_date: string | null };

async function load(id: string) {
  const { company } = await requirePerm("team.manage");
  const supabase = await createClient();
  const { data } = await supabase.from("content_items")
    .select("id, company_id, product_id, platform, format, stage, data, is_test, planned_date")
    .eq("id", id).eq("company_id", company.id).maybeSingle();
  if (!data) back(BASE, "Kontent topilmadi");
  return { supabase, item: data as Item };
}

async function productOf(supabase: Awaited<ReturnType<typeof createClient>>, id: string | null) {
  if (!id) return null;
  const { data } = await supabase.from("products")
    .select("name, category, material, colors, width_mm, height_mm, depth_mm, base_price, warranty_months").eq("id", id).maybeSingle();
  return data;
}

/** N kunlik kontent-reja: har kun uchun bitta kontent (PRODUCT bosqichida). Ikki marta bosilsa — takrorlanmaydi. */
export async function createPlanAction(formData: FormData) {
  const { company } = await requirePerm("team.manage");
  const supabase = await createClient();
  const days = Number(formData.get("days") ?? 7);
  const start = String(formData.get("start") ?? "");
  const platforms = formData.getAll("platform").map(String).filter((p): p is Platform => (PLATFORMS as readonly string[]).includes(p));
  const productId = String(formData.get("product_id") ?? "") || null;
  const isTest = formData.get("is_test") === "on";
  const nonce = String(formData.get("request_id") ?? "").slice(0, 64);
  if (!isIso(start)) back(BASE, "Boshlanish sanasini tanlang");
  if (!platforms.length) back(BASE, "Kamida bitta platformani tanlang");
  if (!Number.isFinite(days) || days < 1 || days > 31) back(BASE, "Davr 1–31 kun");
  if (nonce) {
    const { count } = await supabase.from("content_items").select("id", { count: "exact", head: true })
      .eq("company_id", company.id).eq("data->>plan_nonce", nonce);
    if (count) back(BASE + (isTest ? "?test=1" : ""), "Bu reja allaqachon yaratilgan — takrorlanmadi");
  }
  const product = await productOf(supabase, productId);
  if (productId && !product) back(BASE, "Mahsulot topilmadi");
  const rows = planDates(start, days, platforms).map(({ date, platform }) => ({
    company_id: company.id, product_id: productId, platform, format: defaultFormat(platform), planned_date: date, is_test: isTest,
    title: `${product?.name ?? "Brend kontenti"} — ${platform} ${date.slice(5)}`.slice(0, 200),
    data: nonce ? { plan_nonce: nonce } : {},
  }));
  const { error } = await supabase.from("content_items").insert(rows);
  revalidatePath(BASE);
  back(BASE + (isTest ? "?test=1" : ""), error ? error.message : `${rows.length} ta kontent rejaga qo'shildi (Mahsulot bosqichi)`);
}

/** Joriy bosqich maydonini saqlash (+ format/sana) */
export async function saveStageAction(formData: FormData) {
  const { supabase, item } = await load(String(formData.get("id")));
  const f = STAGE_FIELD[item.stage];
  const patch: Record<string, unknown> = {};
  if (f && formData.has("value")) patch.data = { ...item.data, [f.key]: String(formData.get("value") ?? "").slice(0, 6000) };
  const fmt = String(formData.get("format") ?? "");
  if ((FORMATS as readonly string[]).includes(fmt) && fmt !== item.format) patch.format = fmt;
  const date = String(formData.get("planned_date") ?? "");
  if (isIso(date) && date !== item.planned_date) patch.planned_date = date;
  if (!Object.keys(patch).length) back(`${BASE}/${item.id}`, "O'zgarish yo'q");
  const { error } = await supabase.from("content_items").update(patch).eq("id", item.id);
  revalidatePath(BASE);
  back(`${BASE}/${item.id}`, error ? error.message : "Saqlandi");
}

/** Shablon qoralama — faqat katalog faktlaridan (AI emas), maydon bo'sh bo'lsa */
export async function fillTemplateAction(formData: FormData) {
  const { supabase, item } = await load(String(formData.get("id")));
  const f = STAGE_FIELD[item.stage];
  if (!f) back(`${BASE}/${item.id}`, "Bu bosqichda shablon yo'q");
  if (String(item.data[f.key] ?? "").trim()) back(`${BASE}/${item.id}`, "Maydon to'ldirilgan — shablon ustiga yozilmadi");
  const p = await productOf(supabase, item.product_id);
  const text = templateDraft(item.stage, p, item.platform, item.format);
  const { error } = await supabase.from("content_items")
    .update({ data: { ...item.data, [f.key]: text, [`${f.key}_source`]: "template" } }).eq("id", item.id);
  revalidatePath(BASE);
  back(`${BASE}/${item.id}`, error ? error.message : "Shablon qo'yildi (AI emas) — tekshirib, tahrirlang");
}

/** Keyingi bosqich. QC bosqichida — CEO sifat nazorati (deterministik), o'tsa Boss tasdig'iga yuboriladi. */
export async function advanceAction(formData: FormData) {
  const { member } = await requirePerm("team.manage");
  const { supabase, item } = await load(String(formData.get("id")));
  const to = nextStage(item.stage);
  if (!to || item.stage === "APPROVAL") back(`${BASE}/${item.id}`, item.stage === "APPROVAL" ? "Boss qarorini kuting" : "Oxirgi bosqich");
  const f = STAGE_FIELD[item.stage];
  const video = ["reels", "stories", "video", "shorts"].includes(item.format);
  if (f && item.stage !== "CALENDAR" && !(item.stage === "SCRIPT" && !video) && String(item.data[f.key] ?? "").trim().length < 5) {
    back(`${BASE}/${item.id}`, `"${STAGE_LABEL[item.stage]}" to'ldirilmagan`);
  }
  if (item.stage === "CALENDAR" && !item.planned_date) back(`${BASE}/${item.id}`, "Kalendar sanasini belgilang");

  if (item.stage === "QC") {
    const p = await productOf(supabase, item.product_id);
    const facts: VerifiedFact[] = catalogFacts(p);
    const bd = Number(item.data.boss_discount ?? 0);
    if (bd > 0) facts.push({ kind: "discount", percent: bd, source: "boss" });
    const r = qcContent({ platform: item.platform, format: item.format, data: item.data, facts, isTest: item.is_test });
    const { error: e1 } = await supabase.from("content_items").update({ qc_passed: r.pass, qc_issues: r.issues }).eq("id", item.id);
    if (e1) back(`${BASE}/${item.id}`, e1.message);
    if (!r.pass) { revalidatePath(BASE); back(`${BASE}/${item.id}`, `QC bloklandi: ${r.issues.map((i) => i.message).join("; ")}`); }
    // qc_hash bazada hisoblanadi (md5(data)) — mijoz qiymat yubormaydi
    const { error } = await supabase.rpc("content_mark_qc", { p_id: item.id });
    if (error) back(`${BASE}/${item.id}`, error.message);
  }
  const { error } = await supabase.from("content_items").update({ stage: to }).eq("id", item.id);
  revalidatePath(BASE);
  back(`${BASE}/${item.id}`, error ? error.message : `Bosqich: ${STAGE_LABEL[to]}${to === "APPROVAL" && member.role !== "owner" ? " — Boss tasdig'ini kutmoqda" : ""}`);
}

export async function approveContentAction(formData: FormData) { return decide(formData, true); }
export async function rejectContentAction(formData: FormData) { return decide(formData, false); }
async function decide(formData: FormData, approve: boolean) {
  await requirePerm("team.manage");
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("content_decide", { p_id: id, p_approve: approve, p_note: String(formData.get("note") ?? "").trim() || null });
  revalidatePath(BASE);
  back(`${BASE}/${id}`, error ? error.message : approve ? "Tasdiqlandi — nashrga tayyor (tashqi platformaga avtomatik chiqarilmaydi)" : "Rad etildi — Kopirayting bosqichiga qaytdi");
}

/** Faqat Boss: tasdiqlangan chegirma (QC uchun manba) */
export async function bossFactAction(formData: FormData) {
  const { member } = await requirePerm("team.manage");
  if (member.role !== "owner") back(BASE, "Faqat Boss tasdiqlangan fakt kirita oladi");
  const { supabase, item } = await load(String(formData.get("id")));
  const pct = Number(formData.get("discount") ?? 0);
  if (!Number.isInteger(pct) || pct < 0 || pct > 90) back(`${BASE}/${item.id}`, "Chegirma 0–90% butun son");
  const { error } = await supabase.from("content_items").update({ data: { ...item.data, boss_discount: pct } }).eq("id", item.id);
  revalidatePath(BASE);
  back(`${BASE}/${item.id}`, error ? error.message : pct ? `Boss tasdiqlagan chegirma: ${pct}%` : "Chegirma olib tashlandi");
}

/** Analitika: faqat haqiqiy raqamlar, manba majburiy */
export async function metricsAction(formData: FormData) {
  const { supabase, item } = await load(String(formData.get("id")));
  const source = String(formData.get("source") ?? "").trim();
  if (source.length < 3) back(`${BASE}/${item.id}`, "Raqamlar manbasini yozing (masalan: Instagram Insights)");
  const m: Record<string, unknown> = { source, entered_at: new Date().toISOString() };
  for (const k of ["reach", "views", "likes", "comments", "leads"]) {
    const v = String(formData.get(k) ?? "").trim();
    if (v === "") continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) back(`${BASE}/${item.id}`, `${k}: manfiy bo'lmagan butun son`);
    m[k] = n;
  }
  const { error } = await supabase.from("content_items").update({ metrics: m }).eq("id", item.id);
  revalidatePath(BASE);
  back(`${BASE}/${item.id}`, error ? error.message : "Analitika saqlandi");
}
