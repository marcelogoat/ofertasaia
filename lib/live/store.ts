import "server-only";
import { redis, K } from "@/lib/redis";

/**
 * Live visitors, kept only while they're on the site. Nothing is stored long term.
 *
 * One sorted set: member = the visitor's current state (JSON), score = last heartbeat time.
 * A heartbeat is a single ZADD (1 Redis command). Entries older than ACTIVE_WINDOW_MS are
 * removed when the admin reads the list (and occasionally on heartbeats), so the set
 * only ever holds people who are on the site right now.
 */
export const ACTIVE_WINDOW_MS = 75_000; // heartbeat every 30s; allow one missed beat
const LIVE = K("live");

type State = { sid: string; page: string; section: string; device: string; source: string; firstSeen: number; sectionSince: number };

export async function heartbeat(s: State & { leave?: boolean }) {
  const r = redis();
  const member = JSON.stringify({
    sid: s.sid,
    page: s.page,
    section: s.section,
    device: s.device,
    source: s.source,
    firstSeen: s.firstSeen,
    sectionSince: s.sectionSince,
  } satisfies State);
  if (s.leave) {
    await r.zrem(LIVE, member);
    return;
  }
  await r.zadd(LIVE, { score: Date.now(), member });
  // Keep the set small even if nobody opens the admin (cheap, ~5% of beats).
  if (Math.random() < 0.05) await r.zremrangebyscore(LIVE, 0, Date.now() - ACTIVE_WINDOW_MS);
}

export type LiveSession = State & { lastSeen: number };

export async function activeSessions(): Promise<LiveSession[]> {
  const r = redis();
  const cutoff = Date.now() - ACTIVE_WINDOW_MS;
  const p = r.pipeline();
  p.zremrangebyscore(LIVE, 0, cutoff);
  p.zrange(LIVE, cutoff, "+inf", { byScore: true, withScores: true });
  const [, flat] = await p.exec<[number, (string | number)[]]>();

  // When a visitor changes section their old entry lingers until it expires: keep the newest per visitor.
  const bySid = new Map<string, LiveSession>();
  for (let i = 0; i + 1 < flat.length; i += 2) {
    let s: State;
    try {
      s = JSON.parse(String(flat[i]));
    } catch {
      continue;
    }
    const lastSeen = Number(flat[i + 1]);
    const prev = bySid.get(s.sid);
    if (!prev || prev.lastSeen < lastSeen) bySid.set(s.sid, { ...s, lastSeen });
  }
  return [...bySid.values()].sort((a, b) => b.firstSeen - a.firstSeen);
}
