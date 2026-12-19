import { requirePerm } from "@/lib/session";
import { FactoryForm } from "../FactoryForm";

export default async function NewFactoryPage() {
  await requirePerm("factories.edit");
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Zavod qo&apos;shish</h1>
      <FactoryForm factoryId={null} />
    </div>
  );
}
