import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { PRODUCTS, SHIPPING, type Sku } from "@/lib/pix/catalog";
import { saveDeliveryOrder } from "@/lib/pix/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const digits = (v: string) => v.replace(/\D/g, "");
const str = (max: number) => z.string().trim().min(1).max(max);
const optStr = (max: number) => z.string().trim().max(max).optional();

const bodySchema = z.object({
  orderId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  items: z
    .array(z.object({ sku: z.enum(Object.keys(PRODUCTS) as [Sku, ...Sku[]]), qty: z.number().int().min(1).max(20), size: str(10), color: str(40) }))
    .min(1)
    .max(20),
  frete: z.enum(Object.keys(SHIPPING) as [keyof typeof SHIPPING, ...(keyof typeof SHIPPING)[]]),
  payer: z.object({
    name: str(120),
    email: z.string().trim().email().max(160),
    document: z.string().transform(digits).pipe(z.string().length(11)),
    phone: z.string().transform(digits).pipe(z.string().min(10).max(11)),
  }),
  address: z.object({
    street: str(160),
    number: str(20),
    complement: optStr(80),
    district: optStr(80),
    city: str(80),
    state: z.string().trim().length(2),
    zip: z.string().transform(digits).pipe(z.string().length(8)),
  }),
  delivery: z.object({
    receiver: str(120),
    houseNumber: str(20),
    time: str(60),
    code: optStr(60),
    installments: z
      .number()
      .int()
      .refine((n) => [1, 2, 3, 5, 7].includes(n))
      .optional(),
  }),
  utm: z.record(z.string().regex(/^(utm_(source|medium|campaign|content|term)|src|sck)$/), z.string().max(200)).optional(),
});

/** Places a "pagamento na entrega" order (no online payment). Saved for the admin's delivery area. */
export async function POST(req: NextRequest) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body", fields: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  }
  const { orderId, items, frete, payer, address, delivery, utm } = parsed.data;

  // Full price (no Pix discount) + shipping, computed on the server.
  const products = items.reduce((s, l) => s + PRODUCTS[l.sku].priceCents * l.qty, 0);
  const amountCents = products + SHIPPING[frete].priceCents;

  try {
    await saveDeliveryOrder({
      id: orderId,
      orderId,
      amountCents,
      shippingKey: frete,
      shippingName: SHIPPING[frete].name,
      customer: {
        name: payer.name,
        email: payer.email,
        phone: payer.phone,
        cpf: payer.document,
        address: {
          street: address.street,
          number: address.number,
          complement: address.complement,
          district: address.district,
          city: address.city,
          state: address.state.toUpperCase(),
          zip: address.zip,
        },
        items: items.map((l) => ({ sku: l.sku, name: PRODUCTS[l.sku].name, qty: l.qty, size: l.size, color: l.color, priceCents: PRODUCTS[l.sku].priceCents })),
      },
      delivery: { receiver: delivery.receiver, houseNumber: delivery.houseNumber, time: delivery.time, code: delivery.code || "", installments: delivery.installments || 1 },
      utm: utm && Object.keys(utm).length ? utm : null,
    });
  } catch (err) {
    console.error("[delivery] could not save order", orderId, err);
    return NextResponse.json({ error: "server_error", message: "Não foi possível confirmar o pedido agora. Tente novamente." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, orderId }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
