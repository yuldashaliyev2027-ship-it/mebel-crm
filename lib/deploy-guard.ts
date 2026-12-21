// Muhit izolyatsiyasi (QA audit P0-04). Sof funksiyalar — importlarsiz, Edge middleware va testlarda ishlaydi.
//
// Qoidalar (fail closed):
//  - Baza sozlanmagan → BLOCKED (DB_NOT_CONFIGURED). Hech qachon boshqa (prod) kalitga qaytilmaydi.
//  - Production bo'lmagan muhit (Vercel preview, lokal dev, test) PRODUCTION bazasiga ulangan bo'lsa → BLOCKED
//    (PREVIEW_DB_IS_PRODUCTION): sahifa ochilmaydi, server action/cron/webhook ishlamaydi — prodga yozish imkonsiz.
//  - Production bo'lmagan muhit alohida bazada → FULL, lekin tashqi amallar (Telegram, pullik LLM, reklama) O'CHIQ.
//  - Production → FULL; tashqi amallar boshqa qo'riqchilar (Boss tasdig'i, budjet) ostida.

export const PRODUCTION_SUPABASE_REF_DEFAULT = "eqazayzvoeehvbyqogwz"; // URL'dagi ochiq identifikator, sir emas

export type DeployEnv = "production" | "preview" | "development" | "test";
export type GuardCode = "DB_NOT_CONFIGURED" | "PREVIEW_DB_IS_PRODUCTION";
export type DeploymentGuard = {
  env: DeployEnv;
  dbRef: string | null;
  prodDb: boolean;
  mode: "FULL" | "BLOCKED";
  code?: GuardCode;
  externalActionsAllowed: boolean;
  message: string;
};

type Env = Record<string, string | undefined>;

export function deployEnv(env: Env): DeployEnv {
  if (env.VERCEL_ENV === "production") return "production";
  if (env.VERCEL_ENV === "preview") return "preview";
  if (env.NODE_ENV === "test" || env.APP_ENV === "test") return "test";
  if (env.VERCEL_ENV === "development" || env.NODE_ENV === "development") return "development";
  // Vercel'dan tashqari `next start` (production build): faqat APP_ENV=production aniq berilsa production
  return env.APP_ENV === "production" ? "production" : "development";
}

export function supabaseRef(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname;
    const m = host.match(/^([a-z0-9]{20})\.supabase\.(co|in)$/);
    return m ? m[1] : host; // lokal: 127.0.0.1 / localhost
  } catch {
    return null;
  }
}

export function deploymentGuard(env: Env): DeploymentGuard {
  const e = deployEnv(env);
  const dbRef = supabaseRef(env.NEXT_PUBLIC_SUPABASE_URL);
  const prodRef = env.PRODUCTION_SUPABASE_REF || PRODUCTION_SUPABASE_REF_DEFAULT;
  const prodDb = dbRef === prodRef;
  if (!dbRef || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { env: e, dbRef, prodDb, mode: "BLOCKED", code: "DB_NOT_CONFIGURED", externalActionsAllowed: false,
      message: "Baza sozlanmagan (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY). Ilova xavfsizlik uchun ishga tushmaydi." };
  }
  if (e !== "production" && prodDb) {
    return { env: e, dbRef, prodDb, mode: "BLOCKED", code: "PREVIEW_DB_IS_PRODUCTION", externalActionsAllowed: false,
      message: `Bu ${e} muhit production bazasiga ulangan. Haqiqiy ma'lumotlarni himoya qilish uchun ilova bloklandi. ` +
        "Preview uchun alohida (test) Supabase loyihasi kerak — Boss qarori (Vercel → Preview env: NEXT_PUBLIC_SUPABASE_URL/ANON_KEY)." };
  }
  return { env: e, dbRef, prodDb, mode: "FULL", externalActionsAllowed: e === "production",
    message: e === "production" ? "Production" : `${e}: izolyatsiyalangan baza, tashqi amallar o'chiq` };
}

export class DeploymentBlockedError extends Error {
  code: GuardCode;
  constructor(g: DeploymentGuard) {
    super(`${g.code}: ${g.message}`);
    this.code = g.code!;
    this.name = "DeploymentBlockedError";
  }
}

/** Server klientlari yaratilishidan oldin: BLOCKED bo'lsa — xato (ikkinchi himoya qatlami). */
export function assertDeploymentAllowed(env: Env): DeploymentGuard {
  const g = deploymentGuard(env);
  // `next build` statik prerender: so'rov yo'q, foydalanuvchi sessiyasi yo'q (anon + RLS → bo'sh).
  // Runtime'da har so'rov middleware'da bloklanadi — prerender natijasi hech kimga berilmaydi.
  if (env.NEXT_PHASE === "phase-production-build") return g;
  if (g.mode === "BLOCKED") throw new DeploymentBlockedError(g);
  return g;
}
