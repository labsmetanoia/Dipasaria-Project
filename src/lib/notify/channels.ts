// Which channel carries each customer message. WhatsApp costs money per message (about Rp357 plus VAT for utility
// messages in Indonesia from October 2026); an app notification (web push to the installed shop or a browser the
// customer allowed) is free but reaches only customers who switched it on. Per message type the owner chooses:
//   wa          WhatsApp only (the default before this existed)
//   push_first  app notification when the customer has one; WhatsApp when not, or when it cannot be delivered
//   push        app notification only; nothing when the customer has none
import type { NotifyChannel, Settings, WaKind } from "../types";

export const CHANNEL_LABEL: Record<NotifyChannel, string> = {
  wa: "WhatsApp saja",
  push_first: "Notifikasi dulu, WhatsApp bila tidak ada",
  push: "Notifikasi saja",
};

/**
 * Defaults: news the customer does not have to act on goes by notification first; messages about money or a problem
 * (final invoice, payment reminder, cancellation, guarantee decision, restaurant statement) stay on WhatsApp.
 */
export const DEFAULT_CHANNELS: Record<WaKind, NotifyChannel> = {
  received: "push_first",
  invoice: "wa",
  paid: "push_first",
  delivering: "push_first",
  reminder: "wa",
  cancelled: "wa",
  standing: "push_first",
  delivered: "push_first",
  claim: "wa",
  restock: "push_first",
  statement: "wa",
};

const VALID = new Set<NotifyChannel>(["wa", "push_first", "push"]);

export function channelFor(settings: Pick<Settings, "notify_channels">, kind: WaKind): NotifyChannel {
  const c = settings.notify_channels?.[kind];
  return c && VALID.has(c) ? c : DEFAULT_CHANNELS[kind];
}

/** Only known message types and channels are stored. */
export function cleanChannels(raw: unknown): Partial<Record<WaKind, NotifyChannel>> {
  const out: Partial<Record<WaKind, NotifyChannel>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k in DEFAULT_CHANNELS && VALID.has(v as NotifyChannel)) out[k as WaKind] = v as NotifyChannel;
  }
  return out;
}

/** Notification titles (the body is the same text as the WhatsApp message). */
export const PUSH_TITLE: Record<WaKind, string> = {
  received: "Pesanan diterima",
  invoice: "Tagihan akhir",
  paid: "Pembayaran diterima",
  delivering: "Pesanan sedang diantar",
  reminder: "Menunggu pembayaran",
  cancelled: "Pesanan dibatalkan",
  standing: "Pesanan rutin dibuat",
  delivered: "Pesanan sudah diterima",
  claim: "Keputusan laporan garansi",
  restock: "Tersedia lagi",
  statement: "Ringkasan tagihan",
};

/** Push services browsers use. An endpoint elsewhere is refused (the server would otherwise post to any address). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /^web\.push\.apple\.com$/, /(^|\.)push\.apple\.com$/];

export function endpointAllowed(endpoint: string, testOrigin?: string | null): boolean {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  if (testOrigin && u.origin === testOrigin) return true;
  return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
}

/** Browser subscription keys: p256dh is a 65-byte point, auth 16 bytes, both base64url. */
export function keysValid(p256dh: unknown, auth: unknown): boolean {
  const b64 = (s: unknown, min: number, max: number) => typeof s === "string" && s.length >= min && s.length <= max && /^[A-Za-z0-9_-]+=*$/.test(s);
  return b64(p256dh, 80, 100) && b64(auth, 16, 30);
}

/** Monthly estimate for Pesan WA: messages by channel and what WhatsApp cost or would have cost. */
export function channelStats(rows: Array<{ status: string; provider_id?: string | null }>, costPerMessage: number) {
  // a message the owner sent by hand (wa.me, then "Tandai terkirim") went through the app, not the paid API
  const byHand = (r: { status: string; provider_id?: string | null }) => r.status === "manual" || (r.status === "sent" && r.provider_id === "manual");
  const wa = rows.filter((r) => r.status === "sent" && !byHand(r)).length;
  const pushed = rows.filter((r) => r.status === "pushed").length;
  const manual = rows.filter(byHand).length;
  return { wa, pushed, manual, waCost: wa * costPerMessage, saved: pushed * costPerMessage };
}
