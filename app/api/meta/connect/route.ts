import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requirePerm } from "@/lib/session";
import { loginUrl, metaLoginEnabled } from "@/lib/meta";

/** "Facebook bilan ulash" → Facebook kirish oynasiga yo'naltirish */
export async function GET(req: NextRequest) {
  await requirePerm("team.manage");
  const back = new URL("/integratsiyalar", req.nextUrl.origin);
  if (!metaLoginEnabled()) {
    back.searchParams.set("fb", "sozlanmagan");
    return NextResponse.redirect(back);
  }
  const state = randomBytes(16).toString("hex");
  const redirectUri = new URL("/api/meta/callback", req.nextUrl.origin).toString();
  const res = NextResponse.redirect(loginUrl(redirectUri, state));
  res.cookies.set("fb_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/meta",
    maxAge: 600,
  });
  return res;
}
