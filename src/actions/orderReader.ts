"use server";
// WhatsApp order reader: read a restaurant's chat message into a draft, then place it after a person has checked it.
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getRepo } from "@/lib/data";
import { getPrincipal, type Principal } from "@/lib/auth";
import { can } from "@/lib/roles";
import { logActivity } from "@/lib/activity";
import { availableDates } from "@/lib/pricing";
import { jamRange, nowJakarta } from "@/lib/format";
import { allowedPayments } from "@/lib/standing";
import { notify } from "@/lib/notify/service";
import { reportError } from "@/lib/monitor";
import { catalogueText, MAX_LINES, MAX_MESSAGE, requestText, resolveDraft, usualLines, type Draft } from "@/lib/orderReader";
import { readOrderMessage, ReaderError } from "@/lib/orderReaderAi";
import type { Order, PaymentMethod } from "@/lib/types";

type R<T> = { ok: true; data: T } | { ok: false; error: string };

async function guard(): Promise<Principal> {
  const p = await getPrincipal();
  if (!p || !can(p.role, "customers")) throw new Error("Tidak berwenang.");
  return p;
}

async function restaurant(accountId: string) {
  const a = await (await getRepo()).getAccount(String(accountId));
  if (!a || a.status !== "approved") return null;
  return a;
}

export async function readWaOrderAction(accountId: string, message: string): Promise<R<{ draft: Draft; costUsd: number; tokens: { input: number; cached: number; output: number } }>> {
  const me = await guard();
  const text = String(message ?? "").trim();
  if (text.length < 3) return { ok: false, error: "Tempel pesan WhatsApp restoran dulu." };
  if (text.length > MAX_MESSAGE) return { ok: false, error: `Pesan terlalu panjang (maksimal ${MAX_MESSAGE} karakter). Pecah menjadi beberapa bagian.` };
  const account = await restaurant(accountId);
  if (!account) return { ok: false, error: "Pilih restoran yang akunnya sudah disetujui." };
  const repo = await getRepo();
  const [products, settings, slots, past] = await Promise.all([repo.getProducts(), repo.getSettings(), repo.getSlots(), repo.getOrdersForAccount(account.id, 10)]);
  const now = nowJakarta();
  const dates = availableDates(settings, now);
  const request = requestText({
    accountName: account.business_name, today: now.date, dates,
    slots: slots.filter((s) => s.is_active && s.segment !== "retail").map((s) => `${s.label} ${jamRange(s.start_time, s.end_time)}`),
    usual: usualLines(past.filter((o) => o.status !== "cancelled")),
    message: text,
  });
  try {
    const r = await readOrderMessage(catalogueText(products), request);
    const draft = resolveDraft(r.draft, products, dates);
    await logActivity(me, "order.read", account.business_name, { lines: draft.lines.length, flagged: draft.lines.filter((l) => l.flags.length).length, cost_usd: Math.round(r.costUsd * 10000) / 10000, input_tokens: r.usage.input_tokens, cached_tokens: r.usage.cache_read_input_tokens, output_tokens: r.usage.output_tokens, model: r.model });
    return { ok: true, data: { draft, costUsd: r.costUsd, tokens: { input: r.usage.input_tokens + r.usage.cache_creation_input_tokens, cached: r.usage.cache_read_input_tokens, output: r.usage.output_tokens } } };
  } catch (e) {
    if (e instanceof ReaderError) return { ok: false, error: e.message };
    await reportError("action", e, { path: "/admin/pesanan/baca" });
    return { ok: false, error: "Pesan belum dapat dibaca. Coba lagi, atau masukkan pesanan manual." };
  }
}

export interface ReadOrderInput {
  lines: Array<{ variant_id: string; qty: number; prep_option_id: string | null }>;
  delivery_date: string;
  slot_id: string;
  payment_method: PaymentMethod;
  note: string;
  /** made once per draft on the page: a double tap or retry returns the same order */
  client_ref: string;
}

/** Place the checked draft for the restaurant, at its own prices and terms (the same rules as its checkout). */
export async function placeReadOrderAction(accountId: string, input: ReadOrderInput): Promise<R<Order>> {
  const me = await guard();
  const account = await restaurant(accountId);
  if (!account) return { ok: false, error: "Pilih restoran yang akunnya sudah disetujui." };
  if (!account.area_id) return { ok: false, error: "Akun restoran ini belum punya wilayah pengiriman. Lengkapi di Pelanggan." };
  const lines = (Array.isArray(input?.lines) ? input.lines : []).filter((l) => l && typeof l.variant_id === "string" && Number(l.qty) > 0).slice(0, MAX_LINES);
  if (!lines.length) return { ok: false, error: "Belum ada baris pesanan yang lengkap." };
  if (!allowedPayments(account).includes(input.payment_method)) return { ok: false, error: "Cara bayar ini tidak berlaku untuk restoran ini." };
  if (!/^wa:[A-Za-z0-9-]{8,64}$/.test(String(input.client_ref))) return { ok: false, error: "Muat ulang halaman dan coba lagi." };
  const repo = await getRepo();
  const products = await repo.getProducts();
  const productOf = (variantId: string) => products.find((p) => p.variants.some((v) => v.id === variantId))?.id ?? "";
  const note = `Dari WhatsApp${String(input.note ?? "").trim() ? `: ${String(input.note).trim()}` : ""}`.slice(0, 400);
  const r = await repo.placeOrder({
    lines: lines.map((l) => ({ product_id: productOf(l.variant_id), variant_id: l.variant_id, qty: Number(l.qty), prep_option_id: l.prep_option_id || null })),
    customer_name: account.business_name, phone: account.phone, address: account.address, area_id: account.area_id,
    delivery_date: String(input.delivery_date), slot_id: String(input.slot_id), payment_method: input.payment_method,
    customer_note: note, client_ref: input.client_ref, wa_opt_in: true,
  }, account);
  if (!r.ok) return r;
  await logActivity(me, "order.from_wa", r.data.code, { account: account.business_name, lines: lines.length, total: r.data.total_est });
  const o = r.data;
  after(() => notify(o, "received"));
  revalidatePath("/admin", "layout");
  return r;
}
