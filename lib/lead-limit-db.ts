import "server-only";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { HitFn } from "@/lib/lead-limit";

/**
 * lead_rate_hit() ni service role bilan chaqiradi (0047).
 * Kalit yo'q, deploy-guard to'xtatgan yoki migratsiya qo'llanmagan bo'lsa — xato tashlaydi,
 * checkLeadLimit esa lidni o'tkazib yuboradi (fail-open).
 */
export const leadLimitHit: HitFn = async (buckets, windows) => {
  const adm = tryCreateAdminClient();
  if (!adm.ok) throw new Error(adm.code);
  const { data, error } = await adm.client.rpc("lead_rate_hit", { p_buckets: buckets, p_windows: windows });
  if (error) throw new Error(error.message);
  return data as number[];
};
