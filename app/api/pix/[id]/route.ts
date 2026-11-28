import { NextResponse, type NextRequest } from "next/server";
import QRCode from "qrcode";
import { currentStatus } from "@/lib/pix/statusCache";
import { getTrackingCode, getPixPayload } from "@/lib/pix/store";
import { VenoError } from "@/lib/pix/veno";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Polled by the checkout while the QR is on screen; also used by /pagar to reopen a Pix.
 * Pass ?full=1 to also get the stored Pix payload (code + QR) for the standalone page.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(params.id)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  try {
    const status = await currentStatus(params.id);
    // Once paid, hand the tracking code to the success screen.
    const tracking = status === "paid" ? await getTrackingCode(params.id).catch(() => null) : null;

    if (req.nextUrl.searchParams.get("full") === "1") {
      const payload = await getPixPayload(params.id).catch(() => null);
      if (!payload) return NextResponse.json({ status, tracking, pix: null }, { headers: { "Cache-Control": "no-store" } });
      const qrImage = await QRCode.toDataURL(payload.copyPaste, { margin: 1, width: 440, errorCorrectionLevel: "M" }).catch(() => null);
      return NextResponse.json(
        { status, tracking, pix: { copyPaste: payload.copyPaste, amount: payload.amount, expiresAt: payload.expiresAt, qrImage } },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json({ status, tracking }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const code = err instanceof VenoError ? err.status : 500;
    if (code === 404) return NextResponse.json({ error: "not_found" }, { status: 404 });
    console.error("[pix] status failed", code, err instanceof VenoError ? err.body : err);
    // Tell the page to keep waiting; it will ask again.
    return NextResponse.json({ status: "pending", retry: true }, { headers: { "Cache-Control": "no-store" } });
  }
}
