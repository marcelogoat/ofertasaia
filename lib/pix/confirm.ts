import "server-only";
import { sendCapiEvents } from "@/lib/meta/capi";
import { claimEmail, claimPurchase, ensureTracking, getOrder, getOrderForEmail, markPurchaseSent, releasePurchaseClaim, setStatus } from "./store";
import { sendEmail, siteBase } from "@/lib/email/resend";
import { paidEmail } from "@/lib/email/templates";

/**
 * Called whenever we learn from Veno (webhook or status check) that a charge is paid.
 * Records it and sends the Meta Purchase event exactly once per order.
 */
export async function onPixPaid(id: string, paidAtIso?: string | null) {
  const order = await getOrder(id);
  if (!order) {
    console.warn("[pix] paid charge not found in pix_orders", id);
    return;
  }
  if (order.status !== "paid") {
    const paidAt = paidAtIso ? Date.parse(paidAtIso) : NaN;
    await setStatus(id, "paid", Number.isFinite(paidAt) ? paidAt : Date.now());
  }
  // Generate the tracking code as soon as it's paid (used on the success screen and the e-mail).
  const trackingCode = await ensureTracking(id).catch((err) => {
    console.error("[tracking] could not create code", id, err);
    return null;
  });

  // "Pagamento confirmado" e-mail with the tracking code — sent once per order.
  if (trackingCode) {
    try {
      if (await claimEmail(id, "paid")) {
        const info = await getOrderForEmail(id);
        if (info?.customer?.email) {
          const base = siteBase(info.sourceUrl);
          const mail = paidEmail({
            name: info.customer.name,
            orderCode: "#" + id.replace(/-/g, "").slice(0, 8).toUpperCase(),
            trackingCode,
            trackUrl: `${base}/rastreio?codigo=${trackingCode}`,
            amountCents: info.amountCents,
            shippingName: info.customer.shipping.name,
            items: info.customer.items.map((i) => ({ name: i.name, qty: i.qty, size: i.size, color: i.color, priceCents: i.priceCents })),
            logoUrl: `${base}/images/logo.png`,
            siteUrl: base,
          });
          await sendEmail({ to: info.customer.email, subject: mail.subject, html: mail.html });
        }
      }
    } catch (err) {
      console.error("[email] paid", id, err);
    }
  }

  if (order.purchaseSentAt || !(await claimPurchase(id))) return;

  const ids = [...new Set(order.items.map((i) => i.sku))];
  const result = await sendCapiEvents([
    {
      event_name: "Purchase",
      // Same id the success screen uses for the browser pixel: Meta keeps one.
      event_id: `purchase.${id}`,
      event_time: Math.floor((order.paidAt ?? Date.now()) / 1000),
      event_source_url: order.sourceUrl || process.env.PUBLIC_SITE_URL || "https://bellcinta.com.br/checkout",
      user_data: order.userData,
      custom_data: {
        value: order.amountCents / 100,
        currency: "BRL",
        content_type: "product",
        content_ids: ids,
        contents: order.items.map((i) => ({ id: i.sku, quantity: i.qty, item_price: i.priceCents / 100 })),
        num_items: order.items.reduce((s, i) => s + i.qty, 0),
        order_id: order.orderId,
      },
    },
  ]).catch((err) => {
    console.error("[meta capi] purchase failed", id, err);
    return { ok: false as const };
  });

  if ("skipped" in result) {
    console.warn("[meta capi] purchase skipped: META_PIXEL_ID / META_CAPI_TOKEN not set");
    await releasePurchaseClaim(id);
  } else if (result.ok) {
    await markPurchaseSent(id);
    console.info("[meta capi] purchase sent", id, order.amountCents / 100);
  } else {
    // Let the next webhook retry / status check try again.
    await releasePurchaseClaim(id);
  }
}
