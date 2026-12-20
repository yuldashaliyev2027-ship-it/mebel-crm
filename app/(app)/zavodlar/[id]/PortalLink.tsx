"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { regeneratePortalToken, revokePortal } from "../actions";
import { formatDate } from "@/lib/format";

export function PortalLink({
  factoryId,
  factoryName,
  token,
  canEdit,
  expiresAt,
}: {
  factoryId: string;
  factoryName: string;
  token: string;
  canEdit: boolean;
  expiresAt: string;
}) {
  const expired = new Date(expiresAt).getTime() <= Date.now();
  const daysLeft = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
  const router = useRouter();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => setOrigin(window.location.origin), []);

  const url = `${origin}/zavod/${token}`;
  const message = `Assalomu alaykum! ${factoryName} uchun buyurtmalar sahifasi. Har bosqich tugaganda shu yerda belgilab, rasm yuboring: ${url}`;

  return (
    <section className="card space-y-2">
      <h2 className="font-semibold">Zavod portali</h2>
      <p className="text-sm text-slate-600">
        Zavod shu havola orqali o&apos;ziga yuborilgan buyurtmalarni ko&apos;radi va bosqichni o&apos;zi belgilaydi.
        Login kerak emas. Narx va mijoz ma&apos;lumoti ko&apos;rinmaydi.
      </p>
      {expired ? (
        <p className="rounded bg-rose-50 px-2 py-1 text-sm text-rose-800">Havola yopilgan yoki muddati tugagan. Zavod kira olmaydi — yangi havola yarating.</p>
      ) : (
        <p className={`text-xs ${daysLeft <= 14 ? "text-amber-700" : "text-slate-500"}`}>
          Havola {formatDate(expiresAt)} gacha amal qiladi ({daysLeft} kun). Yangilansa — yana 90 kun.
        </p>
      )}
      <input readOnly value={url} className="input font-mono text-xs" onFocus={(e) => e.target.select()} aria-label="Portal havolasi" />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn py-1"
          onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}
        >
          {copied ? "Nusxa olindi" : "Nusxa olish"}
        </button>
        <a
          className="btn-ghost py-1"
          target="_blank"
          rel="noopener noreferrer"
          href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(message)}`}
        >
          Telegram orqali yuborish
        </a>
        {canEdit && (
          <button
            type="button"
            className="btn-ghost py-1 text-rose-700"
            disabled={pending}
            onClick={() => {
              if (!confirm("Yangi havola yaratilsinmi? Eski havola darhol ishlamay qoladi.")) return;
              start(async () => {
                const res = await regeneratePortalToken(factoryId);
                if (res.error) alert(res.error);
                else router.refresh();
              });
            }}
          >
            Havolani yangilash
          </button>
        )}
        {canEdit && !expired && (
          <button
            type="button"
            className="btn-ghost py-1 text-rose-700"
            disabled={pending}
            onClick={() => {
              if (!confirm("Havola darhol yopilsinmi? Zavod portalga kira olmaydi.")) return;
              start(async () => {
                const res = await revokePortal(factoryId);
                if (res.error) alert(res.error);
                else router.refresh();
              });
            }}
          >
            Havolani yopish
          </button>
        )}
      </div>
    </section>
  );
}
