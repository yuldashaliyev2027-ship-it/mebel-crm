import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service role klient: RLS'ni chetlab o'tadi.
 * Faqat serverda, faqat ruxsat tekshirilgandan KEYIN ishlating (masalan, xodim akkauntini yaratish).
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
