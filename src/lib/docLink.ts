// Signed links to a supplier document (a halal or NKV certificate) from an invoice. The link names the document and
// an expiry day; the signature uses SESSION_SECRET. Restaurants open it without signing in, like their statement.
import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { secret } from "./auth";

const DAY = 86400_000;
const sign = (payload: string) => createHmac("sha256", secret()).update(`doc:${payload}`).digest("base64url").slice(0, 32);

export function docToken(docId: string, validDays = 60): string {
  const payload = `${docId}.${Math.floor(Date.now() / DAY) + validDays}`;
  return `${payload}.${sign(payload)}`;
}

export const docHref = (docId: string) => `/dokumen/${docToken(docId)}`;

/** The document id, or null when the token is forged, malformed or expired. */
export function verifyDocToken(token: string): string | null {
  const m = /^([A-Za-z0-9_-]{1,64})\.(\d{1,8})\.([A-Za-z0-9_-]{32})$/.exec(token);
  if (!m) return null;
  const want = Buffer.from(sign(`${m[1]}.${m[2]}`));
  const got = Buffer.from(m[3]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return Number(m[2]) < Math.floor(Date.now() / DAY) ? null : m[1];
}
