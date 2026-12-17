/**
 * IP blocklist + Pix rate limit, backed by Redis.
 *
 * Edge-safe: used both by the Edge middleware (every request) and by Node route
 * handlers. It builds its own @upstash/redis client from the same env vars as
 * lib/redis.ts, and never imports "server-only" so it can run in the middleware.
 *
 * Every read fails OPEN (returns "not blocked" / "not limited") so a Redis hiccup
 * can never take the whole site down or lock out real buyers.
 *
 * Keys:
 *   bc:blocked_ips          hash    ip -> JSON { at, note }
 *   bc:pixrate:<ip>         string  counter with TTL (Pix generations in the window)
 */
import { Redis } from "@upstash/redis";

let client: Redis | null | undefined;
function r(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  client = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
  return client;
}

const KEY = "bc:blocked_ips";

/** The visitor's IP from the proxy headers (first hop), or Vercel's req.ip. */
export function clientIp(req: { headers: Headers; ip?: string }): string {
  const xff = req.headers.get("x-forwarded-for") || "";
  const first = xff.split(",")[0].trim();
  return first || req.ip || "";
}

export async function isBlocked(ip: string): Promise<boolean> {
  const c = r();
  if (!c || !ip) return false;
  try {
    return Number(await c.hexists(KEY, ip)) === 1;
  } catch {
    return false;
  }
}

export type BlockedIp = { ip: string; at: number; note: string };

export async function listBlocked(): Promise<BlockedIp[]> {
  const c = r();
  if (!c) return [];
  try {
    const raw = await c.hgetall(KEY);
    if (!raw) return [];
    // With automaticDeserialization:false, Upstash returns a flat [field, value, ...] array.
    const entries: [string, string][] = Array.isArray(raw)
      ? (raw as unknown[]).reduce<[string, string][]>((acc, _v, i, arr) => {
          if (i % 2 === 0 && i + 1 < arr.length) acc.push([String(arr[i]), String(arr[i + 1])]);
          return acc;
        }, [])
      : Object.entries(raw as Record<string, string>);
    return entries
      .map(([ip, v]) => {
        let at = 0;
        let note = "";
        try {
          const o = JSON.parse(v);
          at = Number(o.at) || 0;
          note = typeof o.note === "string" ? o.note : "";
        } catch {
          /* legacy / plain value */
        }
        return { ip, at, note };
      })
      .sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

export async function addBlock(ip: string, note = ""): Promise<boolean> {
  const c = r();
  if (!c) return false;
  await c.hset(KEY, { [ip]: JSON.stringify({ at: Date.now(), note }) });
  return true;
}

export async function removeBlock(ip: string): Promise<boolean> {
  const c = r();
  if (!c) return false;
  await c.hdel(KEY, ip);
  return true;
}

/**
 * Counts one Pix generation for this IP and says whether it has gone over the
 * limit inside the rolling window. Stops the "gerando Pix infinito" abuse even
 * before an IP is blocked by hand. Fails open on any Redis error.
 */
export async function tooManyPix(ip: string, limit = 12, windowSec = 600): Promise<boolean> {
  const c = r();
  if (!c || !ip) return false;
  try {
    const key = `bc:pixrate:${ip}`;
    const n = Number(await c.incr(key));
    if (n === 1) await c.expire(key, windowSec);
    return n > limit;
  } catch {
    return false;
  }
}
