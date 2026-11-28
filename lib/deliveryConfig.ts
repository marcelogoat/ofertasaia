import "server-only";
import { redis, K } from "@/lib/redis";

/**
 * Admin-editable config for the "pagamento na entrega" fields: each field's label and an
 * optional mask. In a mask, "X" (or # / 9) is a digit slot and any other character is a
 * literal that the checkout inserts automatically as the lead types. Empty mask = free text.
 * Example: "XXX X" turns 1234 into "123 4".
 */
const KEY = K("deliveryFields");

export type FieldCfg = { label: string; mask: string };
export type DeliveryFields = { numero: FieldCfg; nome: FieldCfg; horario: FieldCfg; codigo: FieldCfg };

export const FIELD_KEYS: (keyof DeliveryFields)[] = ["numero", "nome", "horario", "codigo"];

const DEFAULTS: DeliveryFields = {
  numero: { label: "Número da casa", mask: "" },
  nome: { label: "Nome de quem vai receber", mask: "" },
  horario: { label: "Horário", mask: "" },
  codigo: { label: "Código", mask: "" },
};

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").slice(0, max) : "");

export function normalize(p: unknown): DeliveryFields {
  const src = (p && typeof p === "object" ? (p as Record<string, { label?: unknown; mask?: unknown }>) : {}) || {};
  const out = {} as DeliveryFields;
  for (const k of FIELD_KEYS) {
    const f = src[k] || {};
    out[k] = { label: clean(f.label, 40).trim() || DEFAULTS[k].label, mask: clean(f.mask, 30) };
  }
  return out;
}

export async function getDeliveryFields(): Promise<DeliveryFields> {
  try {
    const raw = (await redis().get(KEY)) as string | null;
    if (raw) return normalize(typeof raw === "string" ? JSON.parse(raw) : raw);
  } catch (err) {
    console.error("[deliveryConfig] read failed", err);
  }
  return DEFAULTS;
}

export async function saveDeliveryFields(p: unknown): Promise<DeliveryFields> {
  const n = normalize(p);
  await redis().set(KEY, JSON.stringify(n));
  return n;
}
