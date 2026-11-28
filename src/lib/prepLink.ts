// Signed link to one delivery date's preparation sheet (cleaning, filleting, portioning) for the cleaning partner at
// the market, who has no back-office login. It shows products, quantities and prep notes only (no customers, no prices)
// and works until the end of the day after the delivery date.
import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { secret } from "./auth";
import { addDays, nowJakarta } from "./format";

const sign = (date: string) => createHmac("sha256", secret()).update(`prep:${date}`).digest("base64url").slice(0, 24);

export const prepHref = (date: string) => `/persiapan/${date}.${sign(date)}`;

/** The delivery date, or null when the token is forged, malformed or past its day. */
export function verifyPrepToken(token: string, today = nowJakarta().date): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})\.([A-Za-z0-9_-]{24})$/.exec(token);
  if (!m) return null;
  const want = Buffer.from(sign(m[1])), got = Buffer.from(m[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return addDays(m[1], 1) < today ? null : m[1];
}
