import "server-only";

/** Minimal client for the Veno Payments Pix API (https://beta.venopayments.com/docs). */

const BASE = (process.env.VENO_API_URL || "https://beta.venopayments.com").replace(/\/+$/, "");

function apiKey() {
  const key = process.env.VENO_API_KEY;
  if (!key) throw new VenoError("VENO_API_KEY is not set", 500);
  return key;
}

export class VenoError extends Error {
  constructor(message: string, public status: number, public body?: unknown) {
    super(message);
  }
}

export type VenoStatus =
  | "pending"
  | "paid"
  | "expired"
  | "cancelled"
  | "refunded"
  | "authorized"
  | "captured"
  | "denied"
  | "chargeback"
  | "disputed";

export type CreatePixInput = {
  amount: number;
  description: string;
  external_id: string;
  callback_url?: string;
  payer: {
    name: string;
    email: string;
    document: string;
    phone: string;
    address?: string;
    city?: string;
    state?: string;
    zip_code?: string;
  };
  products: { external_ref: string; name: string; price: number; quantity: number }[];
  [utm: `utm_${string}`]: string | undefined;
};

export type CreatePixResult = {
  id: string;
  txid: string;
  status: VenoStatus;
  amount: number;
  qr_code?: string;
  qr_code_image?: string;
  pix_copy_paste: string;
  expires_at?: string;
};

export type PixStatusResult = {
  id: string;
  status: VenoStatus;
  amount: number;
  paid_at?: string | null;
  external_id?: string;
};

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) throw new VenoError(`Veno ${init.method || "GET"} ${path} -> ${res.status}`, res.status, body);
  return body as T;
}

export function createPix(input: CreatePixInput) {
  return call<CreatePixResult>("/api/v1/pix", { method: "POST", body: JSON.stringify(input) });
}

export function getPixStatus(id: string) {
  return call<PixStatusResult>(`/api/v1/pix/${encodeURIComponent(id)}/status`);
}

/** Collapses Veno statuses into what the checkout cares about. */
export function simpleStatus(s: VenoStatus | string): "pending" | "paid" | "expired" | "failed" {
  if (s === "paid" || s === "captured") return "paid";
  if (s === "pending" || s === "authorized" || s === "disputed") return "pending";
  if (s === "expired") return "expired";
  return "failed";
}
