import "server-only";

/**
 * Server-side prices (in cents). The browser only sends SKUs and quantities;
 * the amount charged is always computed here, so it can't be tampered with.
 * Keep in sync with the prices shown in public/js/app.js.
 */
export const PRODUCTS = {
  "cinta-pre-moldada": { name: "Cinta Modeladora Pré-Moldada", priceCents: 6990 },
  "sutia-renda-preto": { name: "Sutiã com Renda Pós Preto", priceCents: 3490 },
} as const;

export const SHIPPING = {
  gratis: { name: "Frete Grátis + Seguro Entrega", priceCents: 0 },
  expresso: { name: "Frete Expresso Prioritário", priceCents: 1697 },
} as const;

/** Pix discount on products (not on shipping). */
export const PIX_DISCOUNT = 0.1;

export type Sku = keyof typeof PRODUCTS;
export type ShippingKey = keyof typeof SHIPPING;

export type CartLine = { sku: Sku; qty: number; size: string; color: string };

export type PixLine = { external_ref: string; name: string; price: number; quantity: number };

/** Builds the Veno product lines (unit prices already discounted) and the total. */
export function priceOrder(lines: CartLine[], frete: ShippingKey) {
  const products: PixLine[] = lines.map((l, i) => {
    const p = PRODUCTS[l.sku];
    return {
      external_ref: `${l.sku}-${l.size}-${l.color}-${i}`.toLowerCase().replace(/[^a-z0-9-]/g, ""),
      name: `${p.name} (${l.color} / ${l.size})`,
      price: Math.round(p.priceCents * (1 - PIX_DISCOUNT)),
      quantity: l.qty,
    };
  });
  const ship = SHIPPING[frete];
  if (ship.priceCents > 0) {
    products.push({ external_ref: `frete-${frete}`, name: ship.name, price: ship.priceCents, quantity: 1 });
  }
  const amount = products.reduce((s, p) => s + p.price * p.quantity, 0);
  return { products, amount };
}
