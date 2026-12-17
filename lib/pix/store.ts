import "server-only";
import { redis, K } from "@/lib/redis";
import { generateTrackingCode } from "@/lib/tracking";

/**
 * Pix orders in Redis, saved when the charge is created so the payment confirmation
 * (webhook or polling, maybe minutes later and on another server instance) still knows
 * what was bought and who bought it. Buyer data for Meta is stored already hashed.
 *
 * Layout (cheap to read: the admin lists every order in ~7 commands, however many there are):
 *   bc:orders                 sorted set   id -> createdAt
 *   bc:orders:data            hash         id -> JSON (fixed data: amount, items, customer, ...)
 *   bc:orders:status          hash         id -> pending | paid | expired | ...
 *   bc:orders:paidAt          hash         id -> ms
 *   bc:orders:copiedAt        hash         id -> ms (first "Copiar" click)
 *   bc:orders:copyCount       hash         id -> n
 *   bc:orders:purchaseSentAt  hash         id -> ms (Meta Purchase delivered)
 *   bc:purchase-lock:<id>     string, 2 min TTL (only one sender fires the Purchase)
 * Each mutable field lives in its own hash, so concurrent updates never overwrite each other.
 */

const ORDERS = K("orders");
const DATA = K("orders:data");
const STATUS = K("orders:status");
const PAID_AT = K("orders:paidAt");
const COPIED_AT = K("orders:copiedAt");
const COPY_COUNT = K("orders:copyCount");
const SENT_AT = K("orders:purchaseSentAt");
const TRACK = K("orders:tracking"); // id -> tracking code
const TRACK_CODE = K("tracking:code"); // tracking code -> id
const LOCK = (id: string) => K(`purchase-lock:${id}`);
// "Pagamento na entrega" orders are kept apart from the Pix orders above.
const DELIVERY = K("delivery"); // sorted set: id -> createdAt
const DELIVERY_DATA = K("delivery:data"); // hash: id -> JSON

export type Customer = {
  name: string;
  email: string;
  phone: string;
  cpf: string;
  address: { street: string; number: string; complement?: string; district?: string; city: string; state: string; zip: string };
  items: { sku: string; name: string; qty: number; size: string; color: string; priceCents: number }[];
  shipping: { key: string; name: string; priceCents: number };
};

type OrderData = {
  id: string;
  orderId: string;
  amountCents: number;
  items: { sku: string; qty: number; priceCents: number }[];
  userData: Record<string, unknown>;
  sourceUrl: string | null;
  createdAt: number;
  expiresAt: number | null;
  customer: Customer | null;
  utm: Record<string, string> | null;
  ip?: string | null; // visitor IP that generated the Pix (so the admin can block abusers)
  pix?: { copyPaste: string; amount: number; expiresAt: number | null }; // to reopen the Pix screen from the e-mail link
};

export type PixOrder = {
  id: string;
  orderId: string;
  amountCents: number;
  items: OrderData["items"];
  userData: Record<string, unknown>;
  sourceUrl: string | null;
  status: string;
  paidAt: number | null;
  purchaseSentAt: number | null;
};

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const json = <T,>(v: unknown): T | null => {
  if (v == null) return null;
  try {
    return JSON.parse(String(v)) as T;
  } catch {
    return null;
  }
};

export async function saveOrder(o: {
  id: string;
  orderId: string;
  amountCents: number;
  items: OrderData["items"];
  userData: Record<string, unknown>;
  sourceUrl?: string;
  customer: Customer;
  utm?: Record<string, string>;
  expiresAt?: number | null;
  ip?: string;
  pix?: { copyPaste: string; amount: number; expiresAt: number | null };
}) {
  const r = redis();
  const data: OrderData = {
    id: o.id,
    orderId: o.orderId,
    amountCents: o.amountCents,
    items: o.items,
    userData: o.userData,
    sourceUrl: o.sourceUrl ?? null,
    createdAt: Date.now(),
    expiresAt: o.expiresAt ?? null,
    customer: o.customer,
    utm: o.utm && Object.keys(o.utm).length ? o.utm : null,
    ip: o.ip ?? null,
    pix: o.pix,
  };
  // Same Pix returned twice (idempotent retry): keep the first record.
  const created = await r.hsetnx(DATA, o.id, JSON.stringify(data));
  if (!created) return false;
  const p = r.pipeline();
  p.zadd(ORDERS, { score: data.createdAt, member: o.id });
  p.hsetnx(STATUS, o.id, "pending");
  await p.exec();
  return true; // newly created (so the caller can send the "pending Pix" e-mail once)
}

// ---------- Pagamento na entrega (separate list) ----------
export type DeliveryOrder = {
  id: string;
  orderId: string;
  createdAt: number;
  amountCents: number;
  shippingKey: string;
  shippingName: string;
  customer: { name: string; email: string; phone: string; cpf: string; address: Customer["address"]; items: Customer["items"] };
  delivery: { receiver: string; houseNumber: string; time: string; code: string; installments: number };
  utm: Record<string, string> | null;
};

export async function saveDeliveryOrder(o: Omit<DeliveryOrder, "createdAt">) {
  const r = redis();
  const data: DeliveryOrder = { ...o, createdAt: Date.now() };
  const created = await r.hsetnx(DELIVERY_DATA, o.id, JSON.stringify(data));
  if (!created) return false;
  await r.zadd(DELIVERY, { score: data.createdAt, member: o.id });
  return true;
}

export async function listDeliveryOrders(limit = 500): Promise<DeliveryOrder[]> {
  const r = redis();
  const ids = (await r.zrange(DELIVERY, "+inf", 0, { byScore: true, rev: true, offset: 0, count: limit })) as string[];
  if (!ids.length) return [];
  const raw = (await r.hmget(DELIVERY_DATA, ...ids)) as unknown;
  const map = Array.isArray(raw)
    ? Object.fromEntries(ids.map((id, i) => [id, (raw as unknown[])[i]]))
    : ((raw as Record<string, unknown>) || {});
  return ids.map((id) => json<DeliveryOrder>(map[id])).filter((d): d is DeliveryOrder => !!d);
}

/** Stored Pix payload, for reopening the Pix screen from the e-mail link. */
export async function getPixPayload(id: string) {
  const raw = (await redis().hget(DATA, id)) as string | null;
  const d = json<OrderData>(raw);
  return d?.pix ?? null;
}

/** Full order data for server-side use (e.g. the confirmation e-mail). Never exposed publicly. */
export async function getOrderForEmail(id: string) {
  const raw = (await redis().hget(DATA, id)) as string | null;
  const d = json<OrderData>(raw);
  if (!d || !d.customer) return null;
  return { orderId: d.orderId, amountCents: d.amountCents, sourceUrl: d.sourceUrl, customer: d.customer };
}

/** Sends-once guard for e-mails (SET NX). Returns true for the first caller only. */
export async function claimEmail(id: string, kind: string) {
  return (await redis().set(K(`email:${kind}:${id}`), "1", { nx: true, ex: 7 * 86_400 })) === "OK";
}

export async function getOrder(id: string): Promise<PixOrder | null> {
  const p = redis().pipeline();
  p.hget(DATA, id);
  p.hget(STATUS, id);
  p.hget(PAID_AT, id);
  p.hget(SENT_AT, id);
  const [raw, status, paidAt, sentAt] = await p.exec<[string | null, string | null, string | null, string | null]>();
  const d = json<OrderData>(raw);
  if (!d) return null;
  return {
    id: d.id,
    orderId: d.orderId,
    amountCents: d.amountCents,
    items: d.items,
    userData: d.userData,
    sourceUrl: d.sourceUrl,
    status: status || "pending",
    paidAt: num(paidAt),
    purchaseSentAt: num(sentAt),
  };
}

export async function setStatus(id: string, status: string, paidAt?: number) {
  const p = redis().pipeline();
  p.hset(STATUS, { [id]: status });
  if (paidAt) p.hsetnx(PAID_AT, id, String(paidAt));
  await p.exec();
}

/**
 * Claims the right to send the Purchase event. Returns true for exactly one caller
 * (webhook and polling may race). The lock expires after 2 min if the sender crashes.
 */
export async function claimPurchase(id: string) {
  const r = redis();
  const p = r.pipeline();
  p.hget(STATUS, id);
  p.hget(SENT_AT, id);
  const [status, sent] = await p.exec<[string | null, string | null]>();
  if (status !== "paid" || sent) return false;
  return (await r.set(LOCK(id), "1", { nx: true, ex: 120 })) === "OK";
}

export async function markPurchaseSent(id: string) {
  await redis().hset(SENT_AT, { [id]: String(Date.now()) });
}

export async function releasePurchaseClaim(id: string) {
  await redis().del(LOCK(id));
}

/** Creates the tracking code for an order once it's paid (idempotent). Returns the code. */
export async function ensureTracking(id: string): Promise<string | null> {
  const r = redis();
  const existing = (await r.hget(TRACK, id)) as string | null;
  if (existing) return existing;
  const code = generateTrackingCode();
  const won = await r.hsetnx(TRACK, id, code);
  if (!won) return (await r.hget(TRACK, id)) as string | null;
  await r.hset(TRACK_CODE, { [code]: id });
  return code;
}

export async function getTrackingCode(id: string): Promise<string | null> {
  return (await redis().hget(TRACK, id)) as string | null;
}

export type TrackingData = {
  code: string;
  orderId: string;
  paidAt: number;
  shippingKey: string;
  shippingName: string;
  city: string;
  state: string;
  items: { name: string; qty: number }[];
};

/** Public lookup by tracking code (used by the tracking page). No personal data beyond city/UF. */
export async function getTrackingData(code: string): Promise<TrackingData | null> {
  const r = redis();
  const id = (await r.hget(TRACK_CODE, code)) as string | null;
  if (!id) return null;
  const p = r.pipeline();
  p.hget(DATA, id);
  p.hget(PAID_AT, id);
  const [raw, paidAt] = await p.exec<[string | null, string | null]>();
  const d = json<OrderData>(raw);
  const paid = num(paidAt);
  if (!d || !paid) return null;
  const c = d.customer;
  return {
    code,
    orderId: d.orderId,
    paidAt: paid,
    shippingKey: c?.shipping?.key || "gratis",
    shippingName: c?.shipping?.name || "Frete Grátis + Seguro Entrega",
    city: c?.address?.city || "",
    state: c?.address?.state || "",
    items: c?.items?.map((i) => ({ name: i.name, qty: i.qty })) || [],
  };
}

export async function markCopied(id: string) {
  const r = redis();
  if (!(await r.hexists(DATA, id))) return false;
  const p = r.pipeline();
  p.hsetnx(COPIED_AT, id, String(Date.now()));
  p.hincrby(COPY_COUNT, id, 1);
  await p.exec();
  return true;
}

// ---------- Admin queries ----------

export type AdminOrder = {
  id: string;
  orderId: string;
  status: "paid" | "pending" | "expired" | "failed";
  rawStatus: string;
  amountCents: number;
  createdAt: number;
  paidAt: number | null;
  expiresAt: number | null;
  copiedAt: number | null;
  copyCount: number;
  purchaseSent: boolean;
  tracking: string | null;
  customer: Customer | null;
  utm: Record<string, string> | null;
  ip: string | null;
};

/** Pending charges past their expiry are shown as expired even if no webhook told us. */
function displayStatus(raw: string, expiresAt: number | null): AdminOrder["status"] {
  if (raw === "paid" || raw === "captured") return "paid";
  if (raw === "pending" || raw === "authorized" || raw === "disputed") {
    return expiresAt && expiresAt < Date.now() ? "expired" : "pending";
  }
  if (raw === "expired") return "expired";
  return "failed";
}

export async function listOrders(sinceMs: number, limit = 500): Promise<AdminOrder[]> {
  const r = redis();
  const ids = (await r.zrange(ORDERS, "+inf", sinceMs, { byScore: true, rev: true, offset: 0, count: limit })) as string[];
  if (!ids.length) return [];

  const p = r.pipeline();
  for (const h of [DATA, STATUS, PAID_AT, COPIED_AT, COPY_COUNT, SENT_AT, TRACK]) p.hmget(h, ...ids);
  const res = await p.exec<unknown[]>();
  // HMGET comes back as a field->value object or, inside a pipeline, as a plain array in field order.
  const asMap = (m: unknown): Record<string, string | null> => {
    if (Array.isArray(m)) return Object.fromEntries(ids.map((id, i) => [id, m[i] == null ? null : String(m[i])]));
    return (m as Record<string, string | null>) || {};
  };
  const [data, status, paidAt, copiedAt, copyCount, sentAt, track] = res.map(asMap);

  const out: AdminOrder[] = [];
  for (const id of ids) {
    const d = json<OrderData>(data[id]);
    if (!d) continue;
    const raw = status[id] || "pending";
    out.push({
      id,
      orderId: d.orderId,
      status: displayStatus(raw, d.expiresAt),
      rawStatus: raw,
      amountCents: d.amountCents,
      createdAt: d.createdAt,
      paidAt: num(paidAt[id]),
      expiresAt: d.expiresAt,
      copiedAt: num(copiedAt[id]),
      copyCount: Number(copyCount[id] || 0),
      purchaseSent: !!sentAt[id],
      tracking: track[id] || null,
      customer: d.customer,
      utm: d.utm,
      ip: d.ip ?? null,
    });
  }
  return out;
}
