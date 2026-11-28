import { NextResponse } from "next/server";
import { listOrders } from "@/lib/pix/store";
import { computeTracking, stepsFor } from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** All paid orders that have a tracking code, with their current computed status. */
export async function GET() {
  const orders = await listOrders(0, 2000);
  const now = Date.now();

  const shipments = orders
    .filter((o) => o.tracking && o.status === "paid" && o.customer)
    .map((o) => {
      const c = o.customer!;
      const t = computeTracking({
        code: o.tracking!,
        paidAt: o.paidAt ?? o.createdAt,
        shippingKey: c.shipping.key,
        shippingName: c.shipping.name,
        city: c.address.city,
        state: c.address.state,
        now,
      });
      const steps = stepsFor(c.shipping.key);
      const outForDelivery = !t.delivered && !!t.current && /saiu para entrega/i.test(t.current.title);
      const late = !t.delivered && now > t.estimatedAt; // past the promised day but no "delivered" yet
      return {
        id: o.id,
        code: o.tracking!,
        orderId: o.orderId,
        name: c.name,
        destination: c.address.city && c.address.state ? `${c.address.city}/${c.address.state}` : "—",
        shippingKey: c.shipping.key,
        shippingName: c.shipping.name,
        paidAt: o.paidAt ?? o.createdAt,
        estimatedAt: t.estimatedAt,
        delivered: t.delivered,
        outForDelivery,
        delayed: t.delayed,
        late,
        stage: t.events.length, // how many steps already happened
        totalStages: steps.length,
        currentTitle: t.current?.title ?? "Pagamento confirmado",
        currentDetail: t.current?.detail ?? "",
        currentAt: t.current?.at ?? o.paidAt ?? o.createdAt,
      };
    })
    .sort((a, b) => {
      // Active shipments first (soonest delivery on top); delivered last.
      if (a.delivered !== b.delivered) return a.delivered ? 1 : -1;
      return a.delivered ? b.estimatedAt - a.estimatedAt : a.estimatedAt - b.estimatedAt;
    });

  const kpis = {
    total: shipments.length,
    transit: shipments.filter((s) => !s.delivered && !s.outForDelivery && !s.delayed).length,
    outForDelivery: shipments.filter((s) => s.outForDelivery).length,
    delayed: shipments.filter((s) => s.delayed && !s.delivered).length,
    delivered: shipments.filter((s) => s.delivered).length,
    late: shipments.filter((s) => s.late).length,
  };

  return NextResponse.json({ now, kpis, shipments }, { headers: { "Cache-Control": "no-store" } });
}
