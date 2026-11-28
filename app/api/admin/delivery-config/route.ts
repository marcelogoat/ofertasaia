import { NextResponse, type NextRequest } from "next/server";
import { getDeliveryConfig, saveDeliveryConfig } from "@/lib/deliveryConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: read/save the delivery config (protected by the admin session middleware). */
export async function GET() {
  return NextResponse.json(await getDeliveryConfig(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const cfg = await saveDeliveryConfig(body);
  return NextResponse.json({ ok: true, ...cfg }, { headers: { "Cache-Control": "no-store" } });
}
