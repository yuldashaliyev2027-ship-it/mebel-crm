"use client";

import { useState } from "react";

/** Telegram botga ulash havolasi: nusxa olish yoki Telegram orqali yuborish */
export function TelegramLink({
  url,
  connected,
  shareText,
  compact,
}: {
  url: string | null;
  connected: boolean;
  /** Mijozga yuboriladigan xabar matni (bo'lsa — "Yuborish" tugmasi chiqadi) */
  shareText?: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  if (!url) {
    return compact ? null : (
      <p className="text-xs text-slate-500">Telegram bot sozlanmagan (NEXT_PUBLIC_TELEGRAM_BOT_USERNAME).</p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {connected ? (
        <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">✓ Telegram ulangan</span>
      ) : (
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Telegram ulanmagan</span>
      )}
      <button
        type="button"
        className="text-xs text-brand-600 hover:underline"
        onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}
      >
        {copied ? "nusxa olindi" : "havolani nusxalash"}
      </button>
      {shareText && (
        <a
          className="text-xs text-brand-600 hover:underline"
          target="_blank"
          rel="noopener noreferrer"
          href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`}
        >
          Telegram orqali yuborish
        </a>
      )}
    </div>
  );
}
