import { NextResponse, type NextRequest } from "next/server";
import { heartbeat } from "@/lib/live/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "";
const time = (v: unknown, now: number) => {
  const n = Number(v);
  // Must be within the last day and not in the future.
  return Number.isFinite(n) && n <= now && n > now - 86_400_000 ? Math.floor(n) : now;
};

/** Heartbeat from public/js/live.js (also accepts navigator.sendBeacon text bodies). */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(await req.text());
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const sid = clean(body.sid, 40);
  if (!/^[a-z0-9]{10,40}$/.test(sid)) return NextResponse.json({ ok: false }, { status: 400 });
  const now = Date.now();
  try {
    await heartbeat({
      sid,
      page: clean(body.page, 20) === "checkout" ? "checkout" : "loja",
      section: clean(body.section, 60) || "Navegando",
      device: clean(body.device, 10) === "mobile" ? "mobile" : "desktop",
      source: clean(body.source, 60) || "direto",
      firstSeen: time(body.firstSeen, now),
      sectionSince: time(body.sectionSince, now),
      leave: body.leave === true,
    });
  } catch (err) {
    console.error("[live] heartbeat failed", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return new NextResponse(null, { status: 204 });
}
