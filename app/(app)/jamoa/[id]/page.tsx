import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { EditMemberForm } from "./EditMemberForm";
import { setMemberActive } from "../actions";

export default async function EditMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member: me } = await requirePerm("team.manage");
  const supabase = await createClient();

  const { data: m } = await supabase
    .from("members")
    .select("id, full_name, phone, role, permissions, is_active")
    .eq("id", id)
    .single();
  if (!m) notFound();

  const isOwner = m.role === "owner";
  const isMe = m.id === me.id;

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/jamoa" className="text-sm text-brand-600 hover:underline">← Jamoa</Link>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{m.full_name}</h1>
        <span className="text-sm text-slate-500">{ROLE_LABELS[m.role as Role]}</span>
      </div>

      <EditMemberForm
        memberId={m.id}
        isOwner={isOwner}
        initial={{
          full_name: m.full_name,
          phone: m.phone,
          role: m.role as Role,
          permissions: m.permissions,
        }}
      />

      {!isOwner && !isMe && (
        <section className="card space-y-2">
          <h2 className="font-semibold">{m.is_active ? "Xodimni o'chirish" : "Qayta yoqish"}</h2>
          <p className="text-sm text-slate-600">
            {m.is_active
              ? "Xodim tizimga kira olmaydi. Uning yozishmalari, buyurtmalari va jurnaldagi izlari saqlanadi."
              : "Xodim avvalgi ruxsatlari bilan yana tizimga kira oladi."}
          </p>
          <form action={setMemberActive.bind(null, m.id, !m.is_active)}>
            <button className={m.is_active ? "btn bg-red-600 hover:bg-red-700" : "btn"}>
              {m.is_active ? "O'chirish" : "Qayta yoqish"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
