import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { HitFn } from "@/lib/lead-limit";

/**
 * lead_rate_hit() ni service role bilan chaqiradi (0047).
 * Kalit yo'q yoki baza xato bersa — xato tashlaydi, checkLeadLimit esa lidni o'tkazib yuboradi (fail-open).
 */
export const leadLimitHit: HitFn = async (buckets, windows) => {
  const { data, error } = await createAdminClient().rpc("lead_rate_hit", { p_buckets: buckets, p_windows: windows });
  if (error) throw new Error(error.message);
  return data as number[];
};
