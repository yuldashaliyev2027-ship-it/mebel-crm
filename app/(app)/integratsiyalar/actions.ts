"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { metaEnabled, resolvePageToken, subscribePage } from "@/lib/meta";

export type MetaFormState = { error?: string; ok?: string };

export async function connectMetaPage(_: MetaFormState, formData: FormData): Promise<MetaFormState> {
  const { company } = await requirePerm("team.manage");
  if (!metaEnabled()) return { error: "Avval Vercel'da META_APP_SECRET kiritilishi kerak." };

  const pageId = String(formData.get("page_id") ?? "").replace(/\s/g, "");
  const token = String(formData.get("token") ?? "").trim();
  const assignee = String(formData.get("default_assignee") ?? "") || null;

  if (!/^\d{5,25}$/.test(pageId)) return { error: "Sahifa ID faqat raqamlardan iborat bo'ladi" };
  if (token.length < 20) return { error: "Tokenni to'liq nusxalab qo'ying" };

  let page: { accessToken: string; name: string };
  try {
    page = await resolvePageToken(pageId, token);
    await subscribePage(pageId, page.accessToken);
  } catch (e) {
    return { error: `Meta rad etdi: ${(e as Error).message}` };
  }

  const admin = createAdminClient();
  const { data: existing } = await admin.from("meta_pages").select("company_id").eq("page_id", pageId).maybeSingle();
  if (existing && existing.company_id !== company.id) {
    return { error: "Bu sahifa boshqa kompaniyaga ulangan" };
  }

  if (assignee) {
    const { data: m } = await admin
      .from("members").select("id").eq("id", assignee).eq("company_id", company.id).maybeSingle();
    if (!m) return { error: "Mas'ul xodim topilmadi" };
  }

  const row = {
    company_id: company.id,
    page_id: pageId,
    page_name: page.name,
    access_token: page.accessToken,
    default_assignee: assignee,
    is_active: true,
    last_error: null,
  };
  const { error } = await admin.from("meta_pages").upsert(row, { onConflict: "page_id" });
  if (error) return { error: error.message };

  revalidatePath("/integratsiyalar");
  return { ok: `"${page.name}" ulandi. Endi formadan tushgan lidlar avtomatik keladi.` };
}

async function ownPage(id: string) {
  const { company } = await requirePerm("team.manage");
  const admin = createAdminClient();
  const { data } = await admin
    .from("meta_pages").select("id, page_id").eq("id", id).eq("company_id", company.id).maybeSingle();
  return { admin, page: data };
}

export async function toggleMetaPage(id: string, active: boolean) {
  const { admin, page } = await ownPage(id);
  if (!page) return;
  await admin.from("meta_pages").update({ is_active: active }).eq("id", page.id);
  revalidatePath("/integratsiyalar");
}

export async function setMetaAssignee(id: string, formData: FormData) {
  const { admin, page } = await ownPage(id);
  if (!page) return;
  const a = String(formData.get("default_assignee") ?? "") || null;
  await admin.from("meta_pages").update({ default_assignee: a }).eq("id", page.id);
  revalidatePath("/integratsiyalar");
}

export async function deleteMetaPage(id: string) {
  const { admin, page } = await ownPage(id);
  if (!page) return;
  await admin.from("meta_pages").delete().eq("id", page.id);
  revalidatePath("/integratsiyalar");
}
