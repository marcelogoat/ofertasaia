import { NextResponse, type NextRequest } from "next/server";
import { getTrackingData } from "@/lib/pix/store";
import { computeTracking, isTrackingCode } from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public tracking lookup. Returns the computed timeline for a code; no personal data beyond city/UF. */
export async function GET(_req: NextRequest, { params }: { params: { code: string } }) {
  const code = (params.code || "").toUpperCase();
  if (!isTrackingCode(code)) return NextResponse.json({ error: "invalid_code" }, { status: 400 });

  let data;
  try {
    data = await getTrackingData(code);
  } catch (err) {
    console.error("[track] lookup failed", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const t = computeTracking({
    code,
    paidAt: data.paidAt,
    shippingKey: data.shippingKey,
    shippingName: data.shippingName,
    city: data.city,
    state: data.state,
  });
  return NextResponse.json(
    { ...t, orderId: data.orderId, items: data.items, destination: data.city && data.state ? `${data.city}/${data.state}` : null },
    { headers: { "Cache-Control": "no-store" } }
  );
}
