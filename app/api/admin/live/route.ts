import { NextResponse } from "next/server";
import { activeSessions } from "@/lib/live/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Visitors active in the last ~40s (protected by the Basic Auth middleware on /api/admin/*). */
export async function GET() {
  const sessions = await activeSessions();
  const bySection: Record<string, number> = {};
  for (const s of sessions) bySection[s.section] = (bySection[s.section] || 0) + 1;
  return NextResponse.json(
    {
      now: Date.now(),
      total: sessions.length,
      mobile: sessions.filter((s) => s.device === "mobile").length,
      checkout: sessions.filter((s) => s.page === "checkout").length,
      bySection: Object.entries(bySection)
        .map(([section, count]) => ({ section, count }))
        .sort((a, b) => b.count - a.count),
      sessions,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
