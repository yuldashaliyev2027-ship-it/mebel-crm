/**
 * Supabase bog'langan yozuvni (embed) bitta obyekt sifatida olish.
 * Tiplar generatsiya qilinmaganda supabase-js embed'ni massiv deb hisoblaydi,
 * amalda esa bitta obyekt yoki null keladi — ikkalasini ham to'g'ri o'qiydi.
 */
export function one<T>(x: unknown): T | null {
  if (Array.isArray(x)) return (x[0] ?? null) as T | null;
  return (x ?? null) as T | null;
}
