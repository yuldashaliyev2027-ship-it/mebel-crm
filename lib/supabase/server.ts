import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertDeploymentAllowed } from "@/lib/deploy-guard";

/** Server komponentlar va server action'lar uchun (foydalanuvchi sessiyasi bilan, RLS ishlaydi). */
export async function createClient() {
  assertDeploymentAllowed(process.env); // P0-04: prod bazaga production bo'lmagan muhitdan ulanish yo'q
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Server komponentdan chaqirilganda cookie yozib bo'lmaydi — middleware yangilaydi.
          }
        },
      },
    },
  );
}
