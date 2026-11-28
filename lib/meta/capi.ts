import "server-only";

/** Minimal Meta Conversions API client (server side twin of the browser pixel). */

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v24.0";

export type CapiEvent = {
  event_name: string;
  event_id: string; // same id as the browser pixel event, so Meta deduplicates them
  event_time?: number;
  event_source_url: string;
  action_source?: "website";
  user_data: {
    client_ip_address?: string;
    client_user_agent?: string;
    fbp?: string;
    fbc?: string;
    [hashed: string]: unknown; // em, ph, fn, ln, ct, st, zp, country, external_id (SHA-256)
  };
  custom_data?: Record<string, unknown>;
};

export async function sendCapiEvents(events: CapiEvent[]) {
  const pixelId = process.env.META_PIXEL_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!pixelId || !token) return { skipped: true as const };

  const body: Record<string, unknown> = {
    data: events.map((e) => ({
      action_source: "website",
      event_time: Math.floor(Date.now() / 1000),
      ...e,
    })),
  };
  if (process.env.META_TEST_EVENT_CODE) body.test_event_code = process.env.META_TEST_EVENT_CODE;

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    }
  );
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    // Never log the token; Meta's error body doesn't contain it.
    console.error("[meta capi] error", res.status, JSON.stringify(json).slice(0, 500));
    return { ok: false as const, status: res.status, error: json };
  }
  return { ok: true as const, result: json };
}
