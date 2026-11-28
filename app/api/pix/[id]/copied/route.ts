import { NextResponse, type NextRequest } from "next/server";
import { markCopied } from "@/lib/pix/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The checkout calls this when the buyer presses "Copiar" on the Pix code (shown in the admin). */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(params.id)) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    const ok = await markCopied(params.id);
    return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
  } catch (err) {
    console.error("[pix] markCopied failed", params.id, err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
