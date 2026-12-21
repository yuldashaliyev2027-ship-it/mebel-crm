import "server-only";
import { createClient } from "@supabase/supabase-js";
import { assertDeploymentAllowed } from "@/lib/deploy-guard";

/**
 * Service role klient: RLS'ni chetlab o'tadi.
 * Faqat serverda, faqat ruxsat tekshirilgandan KEYIN ishlating (masalan, xodim akkauntini yaratish).
 */
export function createAdminClient() {
  assertDeploymentAllowed(process.env); // P0-04: prod bazaga production bo'lmagan muhitdan ulanish yo'q
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    // Kalitning o'zi hech qachon logga chiqmaydi — faqat qaysi o'zgaruvchi yo'qligi
    throw new Error(
      `Server sozlamasi to'liq emas: ${!url ? "NEXT_PUBLIC_SUPABASE_URL" : "SUPABASE_SERVICE_ROLE_KEY"} o'rnatilmagan (Vercel → Settings → Environment Variables)`,
    );
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type AdminAvailability =
  | { ok: true; client: ReturnType<typeof createAdminClient> }
  | { ok: false; code: "ADMIN_CONFIGURATION_REQUIRED"; message: string };

/**
 * Admin kalit bo'lmasa xato TASHLAMAYDI (QA P1-05): chaqiruvchi NOT_CONFIGURED holatini ko'rsatadi.
 * Xabarda faqat o'zgaruvchi NOMI bor, qiymati hech qachon yo'q.
 */
export function tryCreateAdminClient(): AdminAvailability {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      ok: false,
      code: "ADMIN_CONFIGURATION_REQUIRED",
      message: "ADMIN_CONFIGURATION_REQUIRED: server admin kaliti (SUPABASE_SERVICE_ROLE_KEY) sozlanmagan — bu amal hozir bajarilmaydi. Ko'rish (o'qish) ishlaydi.",
    };
  }
  return { ok: true, client: createAdminClient() };
}
