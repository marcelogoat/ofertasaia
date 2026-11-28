import "server-only";
import { getPixStatus, simpleStatus } from "./veno";
import { onPixPaid } from "./confirm";

/**
 * Short-lived, per-instance cache of Pix statuses. The checkout polls our API every
 * few seconds; this keeps us well under Veno's rate limit (100 req/min per key)
 * by asking Veno about a given charge at most once every MIN_INTERVAL_MS.
 * Webhooks also write here, so a paid status shows up without waiting.
 */
const MIN_INTERVAL_MS = 5000;
type Entry = { status: ReturnType<typeof simpleStatus>; checkedAt: number };

const g = globalThis as unknown as { __pixStatus?: Map<string, Entry> };
const cache: Map<string, Entry> = (g.__pixStatus ??= new Map());

export function rememberStatus(id: string, status: ReturnType<typeof simpleStatus>) {
  cache.set(id, { status, checkedAt: Date.now() });
  if (cache.size > 5000) {
    // Drop the oldest entries; Maps keep insertion order.
    for (const k of cache.keys()) {
      cache.delete(k);
      if (cache.size <= 4000) break;
    }
  }
}

export async function currentStatus(id: string) {
  const hit = cache.get(id);
  if (hit && (hit.status !== "pending" || Date.now() - hit.checkedAt < MIN_INTERVAL_MS)) return hit.status;
  const res = await getPixStatus(id);
  const status = simpleStatus(res.status);
  rememberStatus(id, status);
  // Fallback for when the webhook can't reach us (local dev) or arrives late.
  if (status === "paid") {
    await onPixPaid(id, res.paid_at).catch((err) => console.error("[pix] onPixPaid failed", id, err));
  }
  return status;
}
