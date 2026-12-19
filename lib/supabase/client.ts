import { createBrowserClient } from "@supabase/ssr";

/** Brauzer uchun (fayl yuklash va h.k.). RLS foydalanuvchi sessiyasi bilan ishlaydi. */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
