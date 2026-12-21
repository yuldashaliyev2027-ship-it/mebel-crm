import { NextResponse, type NextRequest } from "next/server";
import { requirePerm } from "@/lib/session";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { exchangeCode } from "@/lib/meta";

/** Facebook kirishdan qaytish: tokenni saqlab, sahifalar ro'yxatiga qaytaramiz */
export async function GET(req: NextRequest) {
  const { company, member } = await requirePerm("team.manage");
  const back = new URL("/integratsiyalar", req.nextUrl.origin);
  const q = req.nextUrl.searchParams;
  const saved = req.cookies.get("fb_oauth_state")?.value;

  const fail = (code: string) => {
    back.searchParams.set("fb", code);
    const r = NextResponse.redirect(back);
    r.cookies.delete({ name: "fb_oauth_state", path: "/api/meta" });
    return r;
  };

  if (q.get("error")) return fail("bekor");
  const code = q.get("code");
  if (!code || !saved || q.get("state") !== saved) return fail("xato");

  try {
    const redirectUri = new URL("/api/meta/callback", req.nextUrl.origin).toString();
    const fb = await exchangeCode(code, redirectUri);
    const adm = tryCreateAdminClient();
    if (!adm.ok) return NextResponse.json({ ok: false, code: adm.code }, { status: 503 }); // P1-05: kalit yo'q — 500 emas
    const admin = adm.client;
    const { error } = await admin.from("meta_connections").upsert({
      company_id: company.id,
      fb_user_id: fb.userId,
      fb_user_name: fb.userName,
      user_token: fb.token,
      connected_by: member.id,
      created_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
  } catch {
    return fail("xato");
  }

  back.searchParams.set("fb", "ulandi");
  const r = NextResponse.redirect(back);
  r.cookies.delete({ name: "fb_oauth_state", path: "/api/meta" });
  return r;
}
