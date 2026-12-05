// The trader's-pick box promises "this week's contents are written on this page". The promise is kept mechanically:
// the box can be ordered only while the owner's contents for the week are written (Belanja subuh → Kotak pilihan
// pedagang) and less than a week old. Shared by the product page and the order action.
import type { Product } from "./types";

export const CONTENTS_MAX_AGE_DAYS = 7;

export function contentsCurrent(p: Pick<Product, "curated" | "weekly_contents" | "weekly_contents_at">, now = Date.now()): boolean {
  if (!p.curated) return true;
  if (!p.weekly_contents?.trim() || !p.weekly_contents_at) return false;
  return now - Date.parse(p.weekly_contents_at) < CONTENTS_MAX_AGE_DAYS * 86_400_000;
}
