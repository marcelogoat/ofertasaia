import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getPixStatus, simpleStatus } from "@/lib/pix/veno";
import { rememberStatus } from "@/lib/pix/statusCache";
import { onPixPaid } from "@/lib/pix/confirm";
import { setStatus } from "@/lib/pix/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function tokenOk(req: NextRequest) {
  const expected = process.env.VENO_WEBHOOK_SECRET;
  if (!expected) return true; // not configured: rely on re-checking the status with Veno
  const got = req.nextUrl.searchParams.get("token") || "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Veno webhook (deposit.created / deposit.paid / deposit.expired / ...).
 * Sent to the callback_url given when the Pix was created (…/api/pix/webhook?token=SECRET).
 * Veno doesn't sign webhooks, so besides the secret in the URL we never trust the body:
 * we only take the charge id from it and re-read the real status from Veno's API.
 */
export async function POST(req: NextRequest) {
  if (!tokenOk(req)) return NextResponse.json({ ok: false }, { status: 401 });

  let id: string | undefined;
  try {
    const body = (await req.json()) as { data?: { id?: unknown } };
    if (typeof body?.data?.id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.data.id)) id = body.data.id;
  } catch {
    /* ignore */
  }
  if (!id) return NextResponse.json({ ok: false }, { status: 400 });

  try {
    const real = await getPixStatus(id);
    const status = simpleStatus(real.status);
    rememberStatus(id, status);
    console.info("[pix] webhook", id, real.status, real.external_id ?? "");
    if (status === "paid") await onPixPaid(id, real.paid_at);
    else if (status !== "pending") await setStatus(id, real.status).catch(() => {});
  } catch (err) {
    console.error("[pix] webhook handling failed", id, err);
    // 5xx makes Veno retry (up to 3 times).
    return NextResponse.json({ ok: false }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
