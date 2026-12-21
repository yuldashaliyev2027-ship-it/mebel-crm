import type { Metadata } from "next";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { formatPhone } from "@/lib/leads";
import { PortalOrderCard, type PortalOrder } from "./PortalOrderCard";

export const metadata: Metadata = {
  title: "Zavod portali",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

type PortalData = {
  factory: { id: string; name: string };
  company: { name: string; phone: string | null };
  orders: (Omit<PortalOrder, "items" | "history"> & {
    items: (PortalOrder["items"][number] & { sketch_url: string | null })[];
    history: (Omit<PortalOrder["history"][number], "photos"> & { photos: string[] })[];
  })[];
};

export default async function FactoryPortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const adm = tryCreateAdminClient(); // P1-05: kalit yo'q bo'lsa 500 emas, "havola ishlamayapti"
  const { data, error } = adm.ok
    ? await adm.client.rpc("portal_orders", { p_token: token })
    : { data: null, error: { message: adm.code } };

  if (error || !data) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-center">
        <div className="card max-w-sm space-y-2">
          <h1 className="text-lg font-semibold">Havola ishlamayapti</h1>
          <p className="text-sm text-slate-600">
            Havola noto&apos;g&apos;ri yoki eskirgan. Buyurtma bergan sotuvchidan yangi havola so&apos;rang.
          </p>
        </div>
      </main>
    );
  }

  const d = data as PortalData;

  // Eskiz va rasmlar uchun vaqtinchalik havolalar (2 soat)
  const paths = d.orders.flatMap((o) => [
    ...o.items.map((i) => i.sketch_url).filter((p): p is string => !!p),
    ...o.history.flatMap((h) => h.photos ?? []),
  ]);
  const signed = new Map<string, string>();
  if (paths.length && adm.ok) {
    const { data: urls } = await adm.client.storage.from("order-files").createSignedUrls(paths, 7200);
    urls?.forEach((u) => {
      if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
    });
  }

  const orders: PortalOrder[] = d.orders.map((o) => ({
    ...o,
    items: o.items.map(({ sketch_url, ...i }) => ({ ...i, sketch: sketch_url ? (signed.get(sketch_url) ?? null) : null })),
    history: o.history.map((h) => ({ ...h, photos: (h.photos ?? []).map((p) => signed.get(p)).filter((u): u is string => !!u) })),
  }));

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-slate-500">Zavod portali</p>
        <h1 className="text-xl font-bold">{d.factory.name}</h1>
        <p className="text-sm text-slate-600">
          Buyurtmachi: {d.company.name}
          {d.company.phone && <> · <a href={`tel:${d.company.phone}`} className="text-brand-600">{formatPhone(d.company.phone)}</a></>}
        </p>
      </header>

      <div className="rounded-lg bg-brand-50 p-3 text-sm text-brand-700">
        Har bosqich tugaganda shu yerda belgilang va rasm yuboring — sotuvchi va mijoz qo&apos;ng&apos;iroqsiz ko&apos;radi.
      </div>

      {orders.length === 0 ? (
        <div className="card text-sm text-slate-600">Hozir ishda buyurtma yo&apos;q.</div>
      ) : (
        orders.map((o) => <PortalOrderCard key={o.id} token={token} order={o} />)
      )}

      <p className="pb-6 text-center text-xs text-slate-400">
        Bu havolani boshqalarga bermang. Narxlar va mijoz ma&apos;lumotlari bu yerda ko&apos;rsatilmaydi.
      </p>
    </main>
  );
}
