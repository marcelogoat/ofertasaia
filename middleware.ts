import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/adminSession";
import { clientIp, isBlocked } from "@/lib/security/blocklist";

/**
 * Runs on every page and API request (static assets are excluded by the matcher).
 *  1) IP blocklist: a blocked IP can't reach any page or API (fails OPEN on error,
 *     so a Redis hiccup never takes the site down or locks everyone out).
 *  2) Admin area (/admin, /api/admin/*): protected by the signed session cookie,
 *     fails CLOSED (no password configured = nobody gets in).
 */
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[^/]+$).*)"],
};

function blockedPage() {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acesso bloqueado</title><style>html,body{margin:0;height:100%}body{display:flex;align-items:center;justify-content:center;background:#0f0f12;color:#e8e8ea;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center;padding:24px}div{max-width:420px}h1{font-size:20px;margin:0 0 8px}p{color:#a0a0a8;line-height:1.5;margin:0}</style></head><body><div><h1>Acesso bloqueado</h1><p>Seu acesso a esta loja foi bloqueado. Se você acredita que isso é um engano, entre em contato pelo suporte.</p></div></body></html>`;
  return new NextResponse(html, {
    status: 403,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");

  // 1) IP blocklist — whole site.
  try {
    const ip = clientIp(req);
    if (ip && (await isBlocked(ip))) {
      if (isApi) return NextResponse.json({ error: "blocked", message: "Acesso bloqueado." }, { status: 403 });
      return blockedPage();
    }
  } catch {
    // Never let the blocklist check bring the site down.
  }

  // 2) Admin auth — only the admin area.
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/api/admin/");
  if (!isAdmin) return NextResponse.next();

  try {
    if (pathname === "/admin/login") return NextResponse.next();

    if (process.env.ADMIN_PASSWORD && (await verifySessionToken(req.cookies.get(ADMIN_COOKIE)?.value))) {
      return NextResponse.next();
    }
    if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    const login = new URL("/admin/login", req.url);
    if (pathname !== "/admin") login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  } catch {
    // Nunca deixa o middleware derrubar a página (evita 500 MIDDLEWARE_INVOCATION_FAILED).
    if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }
}
