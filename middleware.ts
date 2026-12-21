import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { deploymentGuard } from "@/lib/deploy-guard";

// /zavod/<token> — zavod portali: login yo'q, maxfiy havola bilan kiriladi
// /api/telegram va /api/cron — o'z maxfiy kaliti bilan himoyalangan
const PUBLIC_PATHS = ["/kirish", "/zavod/", "/api/telegram/", "/api/cron/", "/api/meta/", "/api/leads/in/"];

export async function middleware(request: NextRequest) {
  // P0-04: production bo'lmagan muhit prod bazaga ulangan yoki baza sozlanmagan → hech narsa ishlamaydi
  // (sahifa, server action, cron, webhook). Prod kalitlariga fallback yo'q.
  const guard = deploymentGuard(process.env);
  if (guard.mode === "BLOCKED") return blockedResponse(request, guard.code!, guard.message, guard.env);

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Sessiyani yangilaydi. getUser() o'rniga boshqa narsa qo'ymang.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/kirish";
    return NextResponse.redirect(url);
  }

  return response;
}

function blockedResponse(request: NextRequest, code: string, message: string, env: string) {
  const headers = { "cache-control": "no-store", "x-deployment-guard": code };
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, code, env, message }, { status: 503, headers });
  }
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(code)}</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:10vh auto;padding:0 20px;color:#0f172a}
code{background:#f1f5f9;padding:2px 6px;border-radius:4px}.b{border:1px solid #fecaca;background:#fef2f2;border-radius:12px;padding:16px}</style></head>
<body><div class="b"><h1 style="font-size:20px">🔐 Muhit bloklandi: <code>${esc(code)}</code></h1>
<p>${esc(message)}</p><p style="color:#64748b;font-size:14px">Muhit: <code>${esc(env)}</code>. Hech qanday ma'lumot o'qilmadi yoki yozilmadi.</p></div></body></html>`;
  return new NextResponse(html, { status: 503, headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};
