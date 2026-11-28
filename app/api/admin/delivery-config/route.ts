import { NextResponse, type NextRequest } from "next/server";
import { getDeliveryFields, saveDeliveryFields } from "@/lib/deliveryConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: read/save the delivery fields config (protected by the admin session middleware). */
export async function GET() {
  return NextResponse.json({ fields: await getDeliveryFields() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  let body: { fields?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const fields = await saveDeliveryFields(body.fields);
  return NextResponse.json({ ok: true, fields }, { headers: { "Cache-Control": "no-store" } });
}
