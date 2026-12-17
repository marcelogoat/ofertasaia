import "server-only";

/** Email-safe HTML (tables + inline styles). Miracle Belt transactional e-mails. */

const PINK = "#e54e88";
const DARK = "#111111";
const MUTED = "#6b7280";
const BORDER = "#eceef1";
const GREEN = "#16a34a";

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const firstName = (name: string) => esc((name || "").trim().split(/\s+/)[0] || "você");

type Item = { name: string; qty: number; size?: string; color?: string; priceCents?: number };

function itemsRows(items: Item[]) {
  return items
    .map(
      (i) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid ${BORDER};font-size:14px;color:${DARK};">
          <strong>${i.qty}× ${esc(i.name)}</strong>
          ${i.size || i.color ? `<div style="color:${MUTED};font-size:12px;margin-top:2px;">${[i.color, i.size ? "Tam. " + i.size : ""].filter(Boolean).map(esc).join(" · ")}</div>` : ""}
        </td>
        ${i.priceCents != null ? `<td style="padding:10px 0;border-bottom:1px solid ${BORDER};font-size:14px;color:${DARK};text-align:right;white-space:nowrap;">${brl(i.priceCents * i.qty)}</td>` : ""}
      </tr>`
    )
    .join("");
}

function shell(inner: string, opts: { logoUrl: string; siteUrl: string; preheader: string }) {
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="color-scheme" content="light only"/></head>
<body style="margin:0;padding:0;background:#eef0f3;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f3;padding:24px 12px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
      <tr><td align="center" style="padding:6px 0 16px;">
        <a href="${esc(opts.siteUrl)}" style="text-decoration:none;color:${PINK};font-size:20px;font-weight:800;letter-spacing:.12em;">
          <img src="${esc(opts.logoUrl)}" alt="Miracle Belt" width="170" height="53" style="display:inline-block;border:0;max-width:170px;height:auto;vertical-align:middle;" />
        </a>
      </td></tr>
      ${inner}
      <tr><td style="padding:22px 8px;text-align:center;color:${MUTED};font-size:12px;line-height:1.6;">
        Precisa de ajuda com o seu pedido? É só responder este e-mail.<br/>
        © Miracle Belt · Todos os direitos reservados
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

function card(inner: string) {
  return `<tr><td style="background:#ffffff;border-radius:16px;padding:28px 24px;box-shadow:0 1px 3px rgba(16,18,27,.06);">${inner}</td></tr>`;
}

function button(href: string, label: string, color: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
    <td align="center" bgcolor="${color}" style="border-radius:8px;">
      <a href="${esc(href)}" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">${esc(label)}</a>
    </td></tr></table>`;
}

// ---------- Pix gerado (aguardando pagamento) ----------
export function pendingPixEmail(o: {
  name: string;
  amountCents: number;
  copyPaste: string;
  viewUrl: string;
  items: Item[];
  expiresAt?: number | null;
  logoUrl: string;
  siteUrl: string;
}) {
  const validade = o.expiresAt
    ? new Date(o.expiresAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;

  const inner =
    card(`
      <div style="text-align:center;">
        <div style="width:58px;height:58px;margin:0 auto 10px;border-radius:50%;background:#e7f7ee;color:${GREEN};line-height:58px;font-size:24px;font-weight:800;">◆</div>
        <div style="font-size:30px;font-weight:800;color:${DARK};">${brl(o.amountCents)}</div>
        <div style="font-size:14px;font-weight:700;color:${DARK};margin-top:2px;">Pague seu Pix para garantir sua compra</div>
      </div>
      <hr style="border:none;border-top:1px solid ${BORDER};margin:22px 0;"/>
      <p style="font-size:16px;font-weight:700;color:${DARK};margin:0 0 8px;">Olá, ${firstName(o.name)}!</p>
      <p style="font-size:14px;color:${MUTED};line-height:1.6;margin:0 0 6px;">Vimos que você gerou um Pix na Miracle Belt, mas o pagamento ainda não foi concluído.</p>
      <p style="font-size:14px;color:${MUTED};line-height:1.6;margin:0 0 20px;">Para garantir o seu pedido e o envio o quanto antes, é só finalizar o pagamento. Leva menos de 1 minuto.</p>

      <div style="background:#faf7f9;border:1px dashed ${PINK};border-radius:12px;padding:18px;text-align:center;">
        <p style="font-size:14px;font-weight:700;color:${DARK};margin:0 0 10px;">Finalize em 3 passos</p>
        <p style="font-size:13px;color:${MUTED};line-height:1.7;margin:0 0 14px;text-align:left;">
          1. Abra o app do seu banco e escolha <strong style="color:${DARK};">Pix</strong>.<br/>
          2. Escolha pagar com <strong style="color:${DARK};">Pix Copia e Cola</strong>.<br/>
          3. Cole o código abaixo e confirme.
        </p>
        <div style="font-family:Menlo,Consolas,monospace;font-size:11px;color:${MUTED};background:#ffffff;border:1px solid ${BORDER};border-radius:8px;padding:10px;word-break:break-all;line-height:1.5;margin-bottom:16px;">${esc(o.copyPaste)}</div>
        ${button(o.viewUrl, "Visualizar Pix", GREEN)}
        ${validade ? `<p style="font-size:12px;color:${MUTED};margin:14px 0 0;">Válido até ${esc(validade)}</p>` : ""}
      </div>
    `) +
    card(`
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:${MUTED};margin:0 0 10px;">Resumo da compra</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemsRows(o.items)}</table>
    `);

  return {
    subject: `Seu Pix de ${brl(o.amountCents)} está esperando — finalize seu pedido`,
    html: shell(inner, { logoUrl: o.logoUrl, siteUrl: o.siteUrl, preheader: "Falta pouco! Conclua o pagamento via Pix para garantir seu pedido." }),
  };
}

// ---------- Pagamento confirmado (com rastreio) ----------
export function paidEmail(o: {
  name: string;
  orderCode: string;
  trackingCode: string;
  trackUrl: string;
  amountCents: number;
  shippingName: string;
  items: Item[];
  logoUrl: string;
  siteUrl: string;
}) {
  const inner =
    card(`
      <div style="text-align:center;">
        <div style="width:58px;height:58px;margin:0 auto 10px;border-radius:50%;background:#e7f7ee;color:${GREEN};line-height:58px;font-size:28px;">✓</div>
        <div style="font-size:22px;font-weight:800;color:${DARK};">Pagamento confirmado!</div>
        <p style="font-size:14px;color:${MUTED};line-height:1.6;margin:8px 0 0;">Obrigado, ${firstName(o.name)}! Recebemos o pagamento do pedido <strong style="color:${DARK};">${esc(o.orderCode)}</strong> e já estamos preparando o seu envio.</p>
      </div>
      <hr style="border:none;border-top:1px solid ${BORDER};margin:22px 0;"/>
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:${MUTED};margin:0 0 8px;text-align:center;">Seu código de rastreio</p>
      <div style="text-align:center;font-family:Menlo,Consolas,monospace;font-size:22px;font-weight:800;letter-spacing:.04em;color:${DARK};margin-bottom:18px;">${esc(o.trackingCode)}</div>
      <div style="text-align:center;">${button(o.trackUrl, "Acompanhar meu pedido", PINK)}</div>
      <p style="font-size:12px;color:${MUTED};line-height:1.6;margin:16px 0 0;text-align:center;">Você pode acompanhar cada etapa da entrega pelo botão acima, a qualquer momento.</p>
    `) +
    card(`
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:${MUTED};margin:0 0 10px;">Resumo do pedido</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${itemsRows(o.items)}
        <tr><td style="padding:12px 0 0;font-size:13px;color:${MUTED};">Entrega</td><td style="padding:12px 0 0;font-size:13px;color:${DARK};text-align:right;">${esc(o.shippingName)}</td></tr>
        <tr><td style="padding:6px 0 0;font-size:15px;font-weight:800;color:${DARK};">Total pago</td><td style="padding:6px 0 0;font-size:15px;font-weight:800;color:${DARK};text-align:right;">${brl(o.amountCents)}</td></tr>
      </table>
    `);

  return {
    subject: `Pagamento confirmado · Rastreio ${o.trackingCode}`,
    html: shell(inner, { logoUrl: o.logoUrl, siteUrl: o.siteUrl, preheader: `Recebemos seu pagamento! Rastreie seu pedido: ${o.trackingCode}` }),
  };
}
