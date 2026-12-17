import "server-only";

/** Minimal Resend client (https://resend.com/docs). Sends transactional e-mails. */
export async function sendEmail(opts: { to: string; subject: string; html: string; replyTo?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("[email] skipped: RESEND_API_KEY not set");
    return { skipped: true as const };
  }
  const from = process.env.MAIL_FROM || "Miracle Belt <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [opts.to], subject: opts.subject, html: opts.html, reply_to: opts.replyTo }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("[email] send failed", res.status, JSON.stringify(body).slice(0, 300));
      return { ok: false as const, status: res.status };
    }
    return { ok: true as const, id: (body as { id?: string }).id };
  } catch (err) {
    console.error("[email] request failed", err);
    return { ok: false as const };
  }
}

/** Public base URL for links inside e-mails. */
export function siteBase(fallbackUrl?: string | null) {
  const env = process.env.PUBLIC_SITE_URL;
  if (env) return env.replace(/\/+$/, "");
  if (fallbackUrl) {
    try {
      return new URL(fallbackUrl).origin;
    } catch {
      /* ignore */
    }
  }
  return "https://bellcinta.com.br";
}
