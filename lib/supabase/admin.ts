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
