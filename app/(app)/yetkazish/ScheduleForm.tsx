"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoneyInput } from "@/components/MoneyInput";
import { tashkentToday } from "@/lib/money";
import { scheduleDelivery } from "./actions";

/** Yetkazishni rejalash. orders berilsa — buyurtma tanlanadi; orderId berilsa — shu buyurtma uchun. */
export function ScheduleForm({
  orderId,
  orders,
  drivers,
  vehicles = [],
  compact,
}: {
  orderId?: string;
  orders?: { id: string; label: string }[];
  drivers: { id: string; full_name: string }[];
  vehicles?: { id: string; name: string }[];
  compact?: boolean;
}) {
  const router = useRouter();
  const [order, setOrder] = useState(orderId ?? orders?.[0]?.id ?? "");
  const [driver, setDriver] = useState(drivers[0]?.id ?? "");
  const [when, setWhen] = useState(`${tashkentToday(1)}T10:00`);
  const [cost, setCost] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [install, setInstall] = useState(false);
  const [installer, setInstaller] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  if (!order && !orders?.length) {
    return <p className="text-sm text-slate-500">Yetkazishga tayyor buyurtma yo&apos;q.</p>;
  }

  return (
    <form
      className={`grid gap-2 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await scheduleDelivery({ orderId: order, driverId: driver || null, scheduledLocal: when, cost, note, vehicleId: vehicle || null, installRequired: install, installerId: install ? installer || null : null });
          if (res.error) setError(res.error);
          else {
            setDone(true);
            router.refresh();
          }
        });
      }}
    >
      {orders && (
        <select className="input col-span-full" value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Buyurtma">
          {orders.map((o) => (
            <option key={o.id} value={o.id}>{o.label}</option>
          ))}
        </select>
      )}
      <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Qachon" required />
      <select className="input" value={driver} onChange={(e) => setDriver(e.target.value)} aria-label="Haydovchi">
        <option value="">Haydovchi tanlanmagan</option>
        {drivers.map((d) => (
          <option key={d.id} value={d.id}>{d.full_name}</option>
        ))}
      </select>
      <MoneyInput value={cost} onChange={setCost} placeholder="Yetkazish xarajati" />
      {vehicles.length > 0 && (
        <select className="input" value={vehicle} onChange={(e) => setVehicle(e.target.value)} aria-label="Transport">
          <option value="">Transport tanlanmagan</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>{v.name}</option>
          ))}
        </select>
      )}
      <label className="col-span-full flex items-center gap-2 text-sm">
        <input type="checkbox" checked={install} onChange={(e) => setInstall(e.target.checked)} />
        Yig&apos;ib, o&apos;rnatib berish kerak
      </label>
      {install && (
        <select className="input col-span-full" value={installer} onChange={(e) => setInstaller(e.target.value)} aria-label="O'rnatuvchi">
          <option value="">O&apos;rnatuvchi (brigada boshlig&apos;i) tanlanmagan</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>{d.full_name}</option>
          ))}
        </select>
      )}
      <input className="input col-span-full" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh: qavat, lift, yig'ib berish kerakmi..." />
      {error && <p className="col-span-full text-sm text-red-600">{error}</p>}
      {done && !error && <p className="col-span-full text-sm text-emerald-700">Rejalashtirildi</p>}
      <button className="btn col-span-full" disabled={pending}>
        {pending ? "Saqlanmoqda..." : "Yetkazishni rejalash"}
      </button>
    </form>
  );
}
