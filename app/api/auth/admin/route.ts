import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, SESSION_DAYS, checkCredentials, createSessionToken } from "@/lib/adminSession";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Best-effort brute-force brake (per server instance): 8 wrong tries per 15 min per IP.
const WINDOW_MS = 15 * 60_000;
const MAX_FAILS = 8;
const g = globalThis as unknown as { __adminFails?: Map<string, { n: number; since: number }> };
const fails: Map<string, { n: number; since: number }> = (g.__adminFails ??= new Map());

const ipOf = (req: NextRequest) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.ip || "local";

/** Log in: { user, password } -> sets the signed session cookie. */
export async function POST(req: NextRequest) {
  const ip = ipOf(req);
  const f = fails.get(ip);
  if (f && Date.now() - f.since < WINDOW_MS && f.n >= MAX_FAILS) {
    return NextResponse.json({ error: "Muitas tentativas. Espere 15 minutos e tente de novo." }, { status: 429 });
  }

  let body: { user?: unknown; password?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* empty */
  }
  const user = typeof body.user === "string" ? body.user.trim().slice(0, 100) : "";
  const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";

  if (!process.env.ADMIN_PASSWORD) {
    return NextResponse.json({ error: "Painel desativado: configure ADMIN_PASSWORD." }, { status: 503 });
  }
  if (!checkCredentials(user, password)) {
    const cur = f && Date.now() - f.since < WINDOW_MS ? f : { n: 0, since: Date.now() };
    cur.n++;
    fails.set(ip, cur);
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return NextResponse.json({ error: "Usuário ou senha incorretos." }, { status: 401 });
  }

  fails.delete(ip);
  const token = await createSessionToken();
  if (!token) return NextResponse.json({ error: "Configuração inválida." }, { status: 500 });

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return res;
}

/** Log out. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
