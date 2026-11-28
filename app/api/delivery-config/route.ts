import { NextResponse } from "next/server";
import { getDeliveryConfig } from "@/lib/deliveryConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public: the checkout reads the delivery config (payment name + fields). */
export async function GET() {
  const cfg = await getDeliveryConfig();
  return NextResponse.json(cfg, { headers: { "Cache-Control": "no-store" } });
}
