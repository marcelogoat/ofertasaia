import { NextResponse } from "next/server";
import { listDeliveryOrders } from "@/lib/pix/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "Pagamento na entrega" orders (protected by the admin session middleware on /api/admin/*). */
export async function GET() {
  const orders = await listDeliveryOrders(1000);
  const totalCents = orders.reduce((s, o) => s + o.amountCents, 0);
  return NextResponse.json({ now: Date.now(), count: orders.length, totalCents, orders }, { headers: { "Cache-Control": "no-store" } });
}
