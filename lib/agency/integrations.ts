// Integratsiyalar markazi — holat faqat env NOMLARI bo'yicha (qiymatlar hech qachon ko'rsatilmaydi).
// Ulanmagan narsa ulangandek ko'rsatilmaydi. Sof funksiya — test qilinadi.
import { realProviderStatus, PROPOSED_MONTHLY_USD, PROVIDER_IDS, keyVarOf } from "./providers.ts";

type Env = Record<string, string | undefined>;
export type IntegrationState = "on" | "off" | "partial" | "blocked";
export type Integration = { id: string; group: string; name: string; state: IntegrationState; note: string; boss?: string; vars: string[] };

const has = (env: Env, ...v: string[]) => v.every((k) => !!env[k]);

export function integrationRows(env: Env, opts: { externalActionsAllowed: boolean }): Integration[] {
  const ai = realProviderStatus(env, opts.externalActionsAllowed);
  const keys = PROVIDER_IDS.map((p) => ({ p, v: keyVarOf(p), set: !!env[keyVarOf(p)] }));
  const aiState: IntegrationState = ai.state === "READY" ? "on" : ai.state === "BLOCKED_ENVIRONMENT" ? "blocked" : keys.some((k) => k.set) ? "partial" : "off";
  return [
    { id: "supabase", group: "Asosiy", name: "Supabase (CRM bazasi)", vars: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"],
      state: has(env, "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY") ? "on" : "off", note: "Lidlar, buyurtmalar, kassa, agentlar — RLS bilan." },
    { id: "supabase_admin", group: "Asosiy", name: "Server kaliti (service role)", vars: ["SUPABASE_SERVICE_ROLE_KEY"],
      state: has(env, "SUPABASE_SERVICE_ROLE_KEY") ? "on" : "off", note: "Xodim qo'shish, agent navbati, webhooklar uchun.", boss: has(env, "SUPABASE_SERVICE_ROLE_KEY") ? undefined : "Vercel env'ga SUPABASE_SERVICE_ROLE_KEY" },
    { id: "telegram", group: "Kommunikatsiya", name: "Telegram bot", vars: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"],
      state: has(env, "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET") ? (opts.externalActionsAllowed ? "on" : "blocked") : has(env, "TELEGRAM_BOT_TOKEN") ? "partial" : "off",
      note: !has(env, "TELEGRAM_BOT_TOKEN") ? "TELEGRAM_BOT_TOKEN o'rnatilmagan."
        : !has(env, "TELEGRAM_WEBHOOK_SECRET") ? "TELEGRAM_WEBHOOK_SECRET yo'q — webhook himoyasiz, ulanmaydi."
        : opts.externalActionsAllowed ? "Admin buyruqlari: /profit /debts /sales /finance /leads /orders /marketing /approve /reject /stop."
        : "Bu muhitda (preview/dev) haqiqiy xabar yuborilmaydi.",
      boss: has(env, "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET") ? undefined : "Vercel env: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET" },
    { id: "cron", group: "Kommunikatsiya", name: "Avtomatik hisobotlar (cron)", vars: ["CRON_SECRET"], state: has(env, "CRON_SECRET") ? "on" : "off", note: "Ertalab/kechqurun hisobot, agent navbati." },
    { id: "ai", group: "AI", name: `AI provider (${ai.provider ?? "tanlanmagan"}${ai.model ? ", " + ai.model : ""})`, vars: ["AI_PROVIDER", "AI_LLM_MODEL", "AI_LLM_ENABLED", "AI_LLM_MONTHLY_USD", ...keys.map((k) => k.v)],
      state: aiState,
      note: `${ai.reason}. Kalitlar: ${keys.map((k) => `${k.p} ${k.set ? "✓" : "—"}`).join(", ")}. Taklif etilgan oylik limit: $${PROPOSED_MONTHLY_USD}.`,
      boss: ai.state === "READY" ? undefined : "Provider kaliti + AI_LLM_ENABLED=true + AI_LLM_MONTHLY_USD — faqat Boss tasdig'i bilan (pullik)" },
    { id: "sheets", group: "Google", name: "Google Sheets (IBRAT MARKETING OS)", vars: ["GOOGLE_SERVICE_ACCOUNT_JSON", "IBRAT_SHEET_ID"],
      state: has(env, "GOOGLE_SERVICE_ACCOUNT_JSON", "IBRAT_SHEET_ID") ? "on" : "off", note: "O'qish; yozish faqat *_TEST_ONLY varaqlariga.", boss: "Service account + jadvalni unga ulashish" },
    { id: "drive", group: "Google", name: "Google Drive (hisobot/zaxira nusxa)", vars: ["GOOGLE_SERVICE_ACCOUNT_JSON", "IBRAT_DRIVE_FOLDER_ID"],
      state: has(env, "GOOGLE_SERVICE_ACCOUNT_JSON", "IBRAT_DRIVE_FOLDER_ID") ? "partial" : "off", note: "Ilovadan Drive'ga yozish hali yoqilmagan. DB zaxirasi GitHub Actions orqali (shifrlangan artifact).", boss: "Kerak bo'lsa: Drive papkasini service account bilan ulashish" },
    { id: "backup", group: "Xavfsizlik", name: "DB zaxirasi (pg_dump → AES-256)", vars: ["SUPABASE_DB_URL (GitHub secret)", "BACKUP_PASSPHRASE (GitHub secret)"],
      state: "off", note: "Mexanizm tayyor (.github/workflows/db-backup.yml). GitHub secretlarini ilova ko'ra olmaydi — holatni Actions sahifasidan tekshiring.", boss: "GitHub repo secrets: SUPABASE_DB_URL, BACKUP_PASSPHRASE" },
    { id: "errors", group: "Xavfsizlik", name: "Xatolar monitoringi", vars: [], state: "on", note: "Ichki: ai_errors + audit jurnali (Agentlik → Xatolar va audit). Tashqi (Sentry) ulanmagan." },
    { id: "meta_leads", group: "Marketing", name: "Meta Lead Ads (Facebook/Instagram lid formalari)", vars: ["META_APP_ID", "META_APP_SECRET", "META_VERIFY_TOKEN"],
      state: has(env, "META_APP_ID", "META_APP_SECRET", "META_VERIFY_TOKEN") ? "on" : has(env, "META_VERIFY_TOKEN") ? "partial" : "off", note: "Lidlarni CRM'ga avtomatik olish (o'qish).", boss: "Meta ilovasi: META_APP_ID, META_APP_SECRET" },
    { id: "meta_ads", group: "Marketing", name: "Meta Ads (reklama xarajati, CPL, ROAS)", vars: [], state: "off", note: "Ulanmagan — CPL/ROAS 'N/A' ko'rsatiladi. Reklama budjeti hech qachon avtomatik sarflanmaydi." },
    { id: "google_ads", group: "Marketing", name: "Google Ads / GA4 / Search Console", vars: [], state: "off", note: "Ulanmagan. SEO agenti faqat reja beradi." },
    { id: "publish", group: "Marketing", name: "Avto-nashr: Instagram, Telegram kanal, Facebook, TikTok, YouTube", vars: [], state: "off",
      note: "Ataylab o'chiq. Kontent fabrikasi 'Nashrga tayyor' holatigacha olib boradi; nashr — Boss tasdig'i bilan alohida tashqi amal." },
  ];
}
