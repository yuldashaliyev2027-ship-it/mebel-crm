import { requirePerm } from "@/lib/session";
import { NewMemberForm } from "./NewMemberForm";

export default async function NewMemberPage() {
  await requirePerm("team.manage");
  const ready = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Xodim qo&apos;shish</h1>
      {ready ? (
        <NewMemberForm />
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Xodim qo&apos;shish hali sozlanmagan: serverda <b>SUPABASE_SERVICE_ROLE_KEY</b> yo&apos;q.
          Uni Vercel → Settings → Environment Variables bo&apos;limiga qo&apos;shib, Redeploy qiling.
        </div>
      )}
    </div>
  );
}
