"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { NEXT_ACTIONS, ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { setOrderStatus } from "../actions";

const CONFIRM: Partial<Record<OrderStatus, string>> = {
  sent_to_factory: "Buyurtma zavodga yuboriladi. Shundan keyin tarkibini o'zgartirib bo'lmaydi. Davom etamizmi?",
  cancelled: "Buyurtmani bekor qilamizmi?",
};

export function StatusActions({
  orderId,
  status,
  hasFactory,
}: {
  orderId: string;
  status: OrderStatus;
  hasFactory: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const actions = NEXT_ACTIONS[status] ?? [];

  if (!actions.length) return null;

  return (
    <div className="card flex flex-wrap items-center gap-2 py-3">
      <span className="mr-2 text-sm text-slate-600">Keyingi qadam:</span>
      {actions.map((a) => {
        const blocked = a.to === "sent_to_factory" && !hasFactory;
        const cls =
          a.tone === "primary"
            ? "btn"
            : a.tone === "danger"
              ? "btn-ghost text-rose-700"
              : "btn-ghost";
        return (
          <button
            key={a.to}
            type="button"
            className={cls}
            disabled={pending || blocked}
            title={blocked ? "Avval zavodni tanlang" : undefined}
            onClick={() => {
              const msg = CONFIRM[a.to];
              if (msg && !confirm(msg)) return;
              start(async () => {
                setError(null);
                const res = await setOrderStatus(orderId, a.to);
                if (res.error) setError(res.error);
                else router.refresh();
              });
            }}
          >
            {a.label}
          </button>
        );
      })}
      {actions.some((a) => a.to === "sent_to_factory") && !hasFactory && (
        <span className="text-xs text-amber-700">Zavodga yuborish uchun zavodni tanlang</span>
      )}
      {error && <p className="w-full text-sm text-red-600">{error}</p>}
      <span className="sr-only">Joriy holat: {ORDER_STATUS[status].label}</span>
    </div>
  );
}
