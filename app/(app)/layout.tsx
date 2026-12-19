import { Sidebar } from "@/components/Sidebar";
import { BackButton } from "@/components/BackButton";
import { getSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { company, member } = await getSession();

  const trialDaysLeft = Math.ceil(
    (new Date(company.trial_ends_at).getTime() - Date.now()) / 86_400_000,
  );

  return (
    <div className="flex min-h-screen">
      <Sidebar companyName={company.name} member={member} />
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip pt-14 md:pt-0">
        {company.plan === "trial" && (
          <div className="bg-amber-50 px-4 py-2 text-sm text-amber-900 md:px-6">
            {trialDaysLeft > 0
              ? `Bepul sinov: ${trialDaysLeft} kun qoldi`
              : "Bepul sinov tugadi. Ma'lumotlaringiz saqlangan — davom etish uchun tarif tanlang."}
          </div>
        )}
        <div className="hidden px-4 pt-3 md:block md:px-6">
          <BackButton className="-ml-2" />
        </div>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
