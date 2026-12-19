import { requirePerm } from "@/lib/session";
import { createLead } from "../actions";
import { LeadForm } from "../LeadForm";
import { assignableStaff } from "../staff";

export default async function NewLeadPage() {
  const { member } = await requirePerm("leads.edit");
  const staff = await assignableStaff(member);

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Yangi lid</h1>
      <LeadForm action={createLead} staff={staff} submitLabel="Lidni qo'shish" />
    </div>
  );
}
