import { NextResponse } from "next/server";
import { getDeliveryFields } from "@/lib/deliveryConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public: the checkout reads the delivery fields config (labels + masks). */
export async function GET() {
  const fields = await getDeliveryFields();
  return NextResponse.json({ fields }, { headers: { "Cache-Control": "no-store" } });
}
