import { requirePerm } from "@/lib/session";
import { NewMemberForm } from "./NewMemberForm";

export default async function NewMemberPage() {
  await requirePerm("team.manage");
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Xodim qo&apos;shish</h1>
      <NewMemberForm />
    </div>
  );
}
