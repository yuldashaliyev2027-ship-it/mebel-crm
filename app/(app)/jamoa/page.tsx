import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { ROLE_LABELS, type Role } from "@/lib/permissions";

export default async function TeamPage() {
  await requirePerm("team.manage");
  const supabase = await createClient();
  const { data: members } = await supabase
    .from("members")
    .select("id, full_name, phone, role, permissions, is_active, created_at")
    .order("is_active", { ascending: false })
    .order("created_at");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Jamoa</h1>
        <Link href="/jamoa/yangi" className="btn">+ Xodim qo&apos;shish</Link>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Xodim</th>
              <th className="px-4 py-3">Lavozim</th>
              <th className="px-4 py-3">Ruxsatlar</th>
              <th className="px-4 py-3">Holat</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members?.map((m) => (
              <tr key={m.id} className={m.is_active ? "" : "text-slate-400"}>
                <td className="px-4 py-3">
                  <div className="font-medium">{m.full_name}</div>
                  <div className="text-xs text-slate-500">{m.phone ?? "—"}</div>
                </td>
                <td className="px-4 py-3">{ROLE_LABELS[m.role as Role]}</td>
                <td className="px-4 py-3">
                  {m.role === "owner" ? "Hammasi" : `${m.permissions.length} ta`}
                </td>
                <td className="px-4 py-3">
                  {m.is_active ? (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">Faol</span>
                  ) : (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">O&apos;chirilgan</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/jamoa/${m.id}`} className="text-brand-600 hover:underline">
                    Tahrirlash
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
