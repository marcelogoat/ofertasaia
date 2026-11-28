import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/adminSession";

/**
 * Admin protection: a signed session cookie set by the login page (/admin/login).
 * Fails CLOSED: if ADMIN_PASSWORD isn't configured, nobody gets in.
 */
export const config = { matcher: ["/admin/:path*", "/api/admin/:path*"] };

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");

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
