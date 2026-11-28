import { NextResponse, type NextRequest } from "next/server";
import { sendCapiEvents } from "@/lib/meta/capi";
import { PRODUCTS, type Sku } from "@/lib/pix/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Only events the site actually sends from the browser. Add more here as they're implemented.
const ALLOWED_EVENTS = new Set(["PageView", "InitiateCheckout"]);
// Events that carry the cart (value is computed here from server prices, not trusted from the page).
const CART_EVENTS = new Set(["InitiateCheckout"]);

function cartData(items: unknown) {
  if (!Array.isArray(items)) return null;
  const lines = items
    .slice(0, 20)
    .map((i) => ({
      sku: (i as { sku?: unknown })?.sku,
      qty: Number((i as { qty?: unknown })?.qty),
    }))
    .filter((l): l is { sku: Sku; qty: number } =>
      typeof l.sku === "string" && l.sku in PRODUCTS && Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= 20
    );
  if (!lines.length) return null;
  const cents = lines.reduce((s, l) => s + PRODUCTS[l.sku].priceCents * l.qty, 0);
  return {
    value: cents / 100,
    currency: "BRL",
    content_type: "product",
    content_ids: [...new Set(lines.map((l) => l.sku))],
    contents: lines.map((l) => ({ id: l.sku, quantity: l.qty, item_price: PRODUCTS[l.sku].priceCents / 100 })),
    num_items: lines.reduce((s, l) => s + l.qty, 0),
  };
}

/**
 * Browser -> our server -> Meta Conversions API.
 * The browser pixel fires the same event with the same eventID, and Meta keeps only one.
 */
export async function POST(req: NextRequest) {
  let body: { eventName?: unknown; eventId?: unknown; url?: unknown; items?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const eventName = typeof body.eventName === "string" ? body.eventName : "";
  const eventId = typeof body.eventId === "string" ? body.eventId : "";
  const url = typeof body.url === "string" ? body.url.slice(0, 1000) : "";
  if (!ALLOWED_EVENTS.has(eventName) || !/^[A-Za-z0-9._-]{8,80}$/.test(eventId) || !/^https?:\/\//.test(url)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const custom = CART_EVENTS.has(eventName) ? cartData(body.items) : undefined;
  if (custom === null) return NextResponse.json({ ok: false }, { status: 400 });

  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.ip || undefined;
  const result = await sendCapiEvents([
    {
      event_name: eventName,
      event_id: eventId,
      event_source_url: url,
      user_data: {
        client_ip_address: ip,
        client_user_agent: req.headers.get("user-agent") || undefined,
        fbp: req.cookies.get("_fbp")?.value,
        fbc: req.cookies.get("_fbc")?.value,
      },
      ...(custom ? { custom_data: custom } : {}),
    },
  ]).catch((err) => {
    console.error("[meta capi] request failed", err);
    return { ok: false as const };
  });

  // The page doesn't care about the outcome; don't leak Meta's response to it.
  return NextResponse.json({ ok: "ok" in result ? result.ok : false }, { headers: { "Cache-Control": "no-store" } });
}
