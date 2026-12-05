// The business WhatsApp number as visitors see it. On the live site (with a database) the seed's placeholder number is
// treated as "not set", so no page ever sends a customer to a number nobody answers: WhatsApp buttons simply do not
// appear until the owner enters the real number in Back-office → Pengaturan (Sistem shows it as a blocker). Demo mode
// keeps the demo number so every button can be tried.
import "server-only";
import type { Settings } from "./types";
import { isPlaceholderWhatsApp } from "./format";
import { isSupabaseConfigured } from "./data";

export function hasRealWhatsApp(s: Pick<Settings, "whatsapp_number">): boolean {
  return !isPlaceholderWhatsApp(s.whatsapp_number);
}

/** Settings for public pages: whatsapp_number is "" while it is still the placeholder (live site only). */
export function publicSettings<T extends Pick<Settings, "whatsapp_number">>(s: T): T {
  return isSupabaseConfigured() && !hasRealWhatsApp(s) ? { ...s, whatsapp_number: "" } : s;
}
