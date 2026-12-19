"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setOrderFactory } from "../actions";

export function FactoryPicker({
  orderId,
  current,
  factories,
}: {
  orderId: string;
  current: string | null;
  factories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="pt-2">
      <select
        aria-label="Zavodni tanlash"
        className="input py-1"
        defaultValue={current ?? ""}
        disabled={pending}
        onChange={(e) =>
          start(async () => {
            setError(null);
            const res = await setOrderFactory(orderId, e.target.value || null);
            if (res.error) setError(res.error);
            else router.refresh();
          })
        }
      >
        <option value="">Zavodni tanlang...</option>
        {factories.map((f) => (
          <option key={f.id} value={f.id}>{f.name}</option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
