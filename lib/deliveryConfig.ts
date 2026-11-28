import "server-only";
import { redis, K } from "@/lib/redis";

/**
 * Admin-editable config for "pagamento na entrega":
 *  - methodLabel: the name of the payment method shown in the checkout.
 *  - fields: each delivery field's label, type ("letters" or "numbers") and optional mask.
 *    In a mask, "X" (or # / 9) is a digit slot; any other char is inserted automatically
 *    (e.g. "XXX X" turns 1234 into "123 4"). Masks apply to number fields only.
 */
const KEY = K("deliveryFields");

export type FieldType = "letters" | "numbers";
export type FieldCfg = { label: string; type: FieldType; mask: string };
export type DeliveryFields = { numero: FieldCfg; nome: FieldCfg; horario: FieldCfg; codigo: FieldCfg };
export type DeliveryConfig = { methodLabel: string; fields: DeliveryFields };

export const FIELD_KEYS: (keyof DeliveryFields)[] = ["numero", "nome", "horario", "codigo"];

const DEFAULT_METHOD_LABEL = "Pagamento na entrega";
const DEFAULT_FIELDS: DeliveryFields = {
  numero: { label: "Número da casa", type: "numbers", mask: "" },
  nome: { label: "Nome de quem vai receber", type: "letters", mask: "" },
  horario: { label: "Horário", type: "letters", mask: "" },
  codigo: { label: "Código", type: "numbers", mask: "" },
};

const cleanStr = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").slice(0, max) : "");
const cleanType = (v: unknown): FieldType => (v === "numbers" ? "numbers" : "letters");

export function normalize(p: unknown): DeliveryConfig {
  const root = (p && typeof p === "object" ? (p as Record<string, unknown>) : {}) || {};
  const src = (root.fields && typeof root.fields === "object" ? (root.fields as Record<string, { label?: unknown; type?: unknown; mask?: unknown }>) : {}) || {};
  const fields = {} as DeliveryFields;
  for (const k of FIELD_KEYS) {
    const f = src[k] || {};
    fields[k] = {
      label: cleanStr(f.label, 40).trim() || DEFAULT_FIELDS[k].label,
      type: f.type === undefined ? DEFAULT_FIELDS[k].type : cleanType(f.type),
      mask: cleanStr(f.mask, 30),
    };
  }
  return { methodLabel: cleanStr(root.methodLabel, 40).trim() || DEFAULT_METHOD_LABEL, fields };
}

export async function getDeliveryConfig(): Promise<DeliveryConfig> {
  try {
    const raw = (await redis().get(KEY)) as string | null;
    if (raw) return normalize(typeof raw === "string" ? JSON.parse(raw) : raw);
  } catch (err) {
    console.error("[deliveryConfig] read failed", err);
  }
  return { methodLabel: DEFAULT_METHOD_LABEL, fields: DEFAULT_FIELDS };
}

export async function saveDeliveryConfig(p: unknown): Promise<DeliveryConfig> {
  const n = normalize(p);
  await redis().set(KEY, JSON.stringify(n));
  return n;
}
