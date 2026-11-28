/**
 * Admin session cookie: "<expiresAtMs>.<signature>", signed with HMAC-SHA256.
 * Uses Web Crypto so it works both in the Edge middleware and in Node route handlers.
 * The key comes from ADMIN_SESSION_SECRET (or ADMIN_PASSWORD), so changing the
 * password logs every device out.
 */

export const ADMIN_COOKIE = "bc_admin";
export const SESSION_DAYS = 7;

function secret() {
  const s = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD;
  return s && s.length >= 8 ? s : null;
}

async function hmac(data: string) {
  const s = secret();
  if (!s) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`bellcinta-admin:${s}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  let bin = "";
  sig.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Constant-time string comparison (Edge runtime has no crypto.timingSafeEqual). */
export function safeEqual(a: string, b: string) {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function createSessionToken() {
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  const sig = await hmac(`admin:${exp}`);
  return sig ? `${exp}.${sig}` : null;
}

export async function verifySessionToken(token: string | undefined) {
  if (!token) return false;
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !sig) return false;
  const expected = await hmac(`admin:${exp}`);
  return !!expected && safeEqual(sig, expected);
}

export function checkCredentials(user: string, pass: string) {
  const u = process.env.ADMIN_USER || "admin";
  const p = process.env.ADMIN_PASSWORD;
  if (!p) return false;
  // Evaluate both so timing doesn't reveal which one was wrong.
  const okUser = safeEqual(user, u);
  const okPass = safeEqual(pass, p);
  return okUser && okPass;
}
