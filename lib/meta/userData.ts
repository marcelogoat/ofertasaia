import "server-only";
import { createHash } from "node:crypto";

/** Meta "customer information parameters": normalized, then SHA-256 hashed. */

const sha = (v: string) => createHash("sha256").update(v, "utf8").digest("hex");
const plain = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function hashedUserData(p: {
  email?: string;
  phone?: string;
  name?: string;
  city?: string;
  state?: string;
  zip?: string;
  document?: string;
}) {
  const out: Record<string, string[]> = {};
  const add = (key: string, value: string | undefined) => {
    if (value) out[key] = [sha(value)];
  };

  add("em", p.email?.trim().toLowerCase());
  if (p.phone) {
    const d = p.phone.replace(/\D/g, "");
    add("ph", d.length >= 12 && d.startsWith("55") ? d : `55${d}`);
  }
  if (p.name) {
    const parts = p.name.trim().split(/\s+/);
    add("fn", plain(parts[0] || ""));
    if (parts.length > 1) add("ln", plain(parts[parts.length - 1]));
  }
  add("ct", p.city ? plain(p.city) : undefined);
  add("st", p.state ? plain(p.state).slice(0, 2) : undefined);
  add("zp", p.zip?.replace(/\D/g, ""));
  add("country", "br");
  add("external_id", p.document?.replace(/\D/g, ""));
  return out;
}
