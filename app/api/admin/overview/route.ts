import { NextResponse, type NextRequest } from "next/server";
import { listOrders } from "@/lib/pix/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Brazil (São Paulo) has no daylight saving time since 2019: fixed UTC-3.
const TZ_OFFSET_MS = -3 * 3600_000;
const DAY = 86_400_000;
const startOfDayBR = (ms: number) => Math.floor((ms + TZ_OFFSET_MS) / DAY) * DAY - TZ_OFFSET_MS;

const RANGES = { today: 1, "7d": 7, "30d": 30, "90d": 90 } as const;
type Range = keyof typeof RANGES;

/** Admin dashboard data (protected by the admin session middleware on /api/admin/*). */
export async function GET(req: NextRequest) {
  const range = (req.nextUrl.searchParams.get("range") || "7d") as Range;
  const days = RANGES[range] ?? 7;
  const now = Date.now();
  const since = startOfDayBR(now) - (days - 1) * DAY;

  const orders = await listOrders(since, 2000);

  const paid = orders.filter((o) => o.status === "paid");
  const revenueCents = paid.reduce((s, o) => s + o.amountCents, 0);
  const copied = orders.filter((o) => o.copiedAt);

  // Paid revenue per bucket: hours for "today", days otherwise.
  const hourly = range === "today";
  const bucketMs = hourly ? 3600_000 : DAY;
  const buckets = hourly ? 24 : days;
  const series = Array.from({ length: buckets }, (_, i) => ({
    start: since + i * bucketMs,
    revenueCents: 0,
    paid: 0,
    generated: 0,
  }));
  for (const o of orders) {
    const gi = Math.floor((o.createdAt - since) / bucketMs);
    if (series[gi]) series[gi].generated++;
    if (o.status === "paid") {
      const pi = Math.floor(((o.paidAt ?? o.createdAt) - since) / bucketMs);
      if (series[pi]) {
        series[pi].revenueCents += o.amountCents;
        series[pi].paid++;
      }
    }
  }

  return NextResponse.json(
    {
      range,
      since,
      now,
      hourly,
      kpis: {
        revenueCents,
        paid: paid.length,
        generated: orders.length,
        pending: orders.filter((o) => o.status === "pending").length,
        expired: orders.filter((o) => o.status === "expired" || o.status === "failed").length,
        copied: copied.length,
        copiedNotPaid: copied.filter((o) => o.status !== "paid").length,
        avgTicketCents: paid.length ? Math.round(revenueCents / paid.length) : 0,
      },
      series,
      orders,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
