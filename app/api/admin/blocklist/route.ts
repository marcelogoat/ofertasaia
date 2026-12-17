import { NextResponse, type NextRequest } from "next/server";
import { addBlock, listBlocked, removeBlock } from "@/lib/security/blocklist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Blocked IPs (protected by the admin session middleware on /api/admin/*). */

// Loose IPv4 / IPv6 check (we only need to reject obvious junk).
const isValidIp = (ip: string) =>
  /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || (/^[0-9a-fA-F:]+$/.test(ip) && ip.includes(":") && ip.length <= 45);

export async function GET() {
  return NextResponse.json({ blocked: await listBlocked() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { ip?: unknown; note?: unknown } | null;
  const ip = String(body?.ip ?? "").trim();
  const note = String(body?.note ?? "").slice(0, 120);
  if (!isValidIp(ip)) return NextResponse.json({ error: "invalid_ip" }, { status: 400 });
  await addBlock(ip, note);
  return NextResponse.json({ ok: true, blocked: await listBlocked() });
}

export async function DELETE(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { ip?: unknown } | null;
  const ip = String(body?.ip ?? "").trim();
  if (!ip) return NextResponse.json({ error: "invalid_ip" }, { status: 400 });
  await removeBlock(ip);
  return NextResponse.json({ ok: true, blocked: await listBlocked() });
}
