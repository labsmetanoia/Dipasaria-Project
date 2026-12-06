// Building a corporate gift batch on the server: the recipient sheet checked, the deliveries scheduled, every order
// priced at the company's own terms. The same function serves the preview and the order, so what is ordered is always
// rebuilt from the sheet here, never taken from the browser.
import "server-only";
import type { Repo } from "./data/repo";
import type { BusinessAccount, PaymentMethod, PlaceOrderInput, Product } from "./types";
import { availableDates, quote, slotsForSegment } from "./pricing";
import { campaignDates, campaignState } from "./campaigns";
import { buildLedger, termsBlock } from "./receivables";
import { nowJakarta, jamRange } from "./format";
import { checkRecipients, parseSheet, schedule, MAX_RECIPIENTS, DEFAULT_PER_DAY, type Scheduled } from "./giftBatch";

export interface GiftBatchInput {
  sheet: string;
  variant_id: string;
  prep_option_id: string | null;
  qty: number;
  sender_name: string;
  card_default: string;
  payment_method: "terms" | "transfer";
  per_day: number;
  /** earliest delivery day wanted (optional) */
  from_day: string | null;
  client_ref: string;
}

export interface GiftBatchPlan {
  recipients: Array<Scheduled & { total: number }>;
  errors: string[];
  days: string[];
  slots: Array<{ id: string; label: string }>;
  payments: Array<"terms" | "transfer">;
  termsBlocked: string | null;
  product: { name: string; label: string; unit_price: number } | null;
  total: number;
  ok: number;
}

/** Products a company can send as a gift: active, not weighed (the price must be known), seasonal ones while open. */
export function giftProducts(products: Product[], campaigns: Awaited<ReturnType<Repo["getCampaigns"]>>, cutoff: string) {
  const now = nowJakarta();
  return products.filter((p) => p.is_active && !p.is_catch_weight && (!p.campaign_id || campaigns.some((c) => c.id === p.campaign_id && c.is_active && campaignState(c, now, cutoff) === "open")));
}

export async function planGiftBatch(repo: Repo, account: BusinessAccount, input: GiftBatchInput): Promise<GiftBatchPlan> {
  const [products, settings, areas, allSlots, campaigns, receivables] = await Promise.all([
    repo.getProducts(), repo.getSettings(), repo.getAreas(), repo.getSlots(), repo.getCampaigns({ includeInactive: true }), repo.listReceivables({ accountId: account.id }),
  ]);
  const now = nowJakarta();
  const errors: string[] = [];
  const slots = slotsForSegment(allSlots, "business").map((s) => ({ id: s.id, label: `${s.label} ${jamRange(s.start_time, s.end_time)}`, capacity: s.capacity }));
  const product = giftProducts(products, campaigns, settings.cutoff_time).find((p) => p.variants.some((v) => v.id === input.variant_id && v.is_active));
  const variant = product?.variants.find((v) => v.id === input.variant_id);
  if (!product || !variant) errors.push("Pilih hadiah dari daftar.");
  const prep = product && input.prep_option_id ? product.prep_options.find((o) => o.id === input.prep_option_id) ?? null : null;
  if (input.prep_option_id && !prep) errors.push("Cara penyiapan tidak tersedia untuk hadiah ini.");
  const qty = Number(input.qty);
  if (variant && (!(qty > 0) || qty < variant.min_qty || qty > 50)) errors.push(`Jumlah per penerima minimal ${variant.min_qty}.`);
  const sender = String(input.sender_name ?? "").trim();
  if (sender.length < 2 || sender.length > 60) errors.push("Nama pengirim di kartu harus 2–60 karakter.");
  const perDay = Math.max(1, Math.min(300, Math.round(Number(input.per_day) || DEFAULT_PER_DAY)));

  // delivery days: a seasonal gift's own window, otherwise the usual ordering days; from the day asked for
  const campaign = product?.campaign_id ? campaigns.find((c) => c.id === product.campaign_id) ?? null : null;
  let days = campaign ? campaignDates(campaign, settings, now) : availableDates(settings, now);
  if (input.from_day) days = days.filter((d) => d >= input.from_day!);
  if (!days.length) errors.push("Tidak ada hari kirim yang tersedia untuk pilihan ini.");

  const sheet = parseSheet(String(input.sheet ?? "").slice(0, 200_000));
  const checked = checkRecipients(sheet, areas, String(input.card_default ?? "").slice(0, 300));
  if (!checked.length) errors.push("Belum ada penerima. Tempel daftar penerima dari spreadsheet.");
  if (checked.length > MAX_RECIPIENTS) errors.push(`Maksimal ${MAX_RECIPIENTS} penerima per kiriman. Bagi menjadi beberapa kiriman.`);
  const list = checked.slice(0, MAX_RECIPIENTS);

  // remaining room per day and slot (slot capacity minus orders already booked)
  const usage = days.length ? await repo.getSlotUsage(days) : {};
  const room: Record<string, number> = {};
  for (const d of days) for (const s of slots) room[`${d}|${s.id}`] = Math.max(0, s.capacity - (usage[`${d}|${s.id}`] ?? 0));
  const scheduled = schedule(list, days, slots, room, perDay);

  // price per recipient at the company's terms (its discount and contract prices; delivery fee per address)
  const recipients = scheduled.map((r) => {
    if (!product || !variant || r.errors.length || !r.area_id) return { ...r, total: 0 };
    const q = quote({ settings, products, areas, promos: [], account, now }, { lines: [{ product_id: product.id, variant_id: variant.id, qty, prep_option_id: prep?.id ?? null }], area_id: r.area_id, delivery_date: r.delivery_date });
    const blocking = q.errors.filter((e) => !/minimal pesanan/i.test(e));
    if (blocking.length) r.errors.push(...blocking);
    return { ...r, total: q.total };
  });
  const good = recipients.filter((r) => !r.errors.length);
  const total = good.reduce((s, r) => s + r.total, 0);
  if (variant && variant.stock_qty !== null && good.length * qty > variant.stock_qty) errors.push(`Stok ${product!.name} tinggal ${variant.stock_qty}. Kurangi jumlah penerima atau hubungi kami.`);

  const ledger = buildLedger(account, receivables.orders, receivables.payments, receivables.allocations);
  const termsBlocked = account.payment_terms === "prepaid" ? "Akun ini belum memiliki fasilitas tempo. Bayar dengan transfer, atau hubungi kami untuk fasilitas tempo." : termsBlock(ledger, account, settings, total);
  const payments: Array<"terms" | "transfer"> = termsBlocked ? ["transfer"] : ["terms", "transfer"];
  if (input.payment_method === "terms" && termsBlocked) errors.push(termsBlocked);

  return {
    recipients, errors, days, slots: slots.map(({ id, label }) => ({ id, label })), payments, termsBlocked,
    product: product && variant ? { name: product.name, label: variant.label, unit_price: recipients.find((r) => r.total)?.total ?? 0 } : null,
    total, ok: good.length,
  };
}

/** The orders to create (gift fields set; the company pays, the recipient gets the box). Only when nothing is wrong. */
export function batchOrders(account: BusinessAccount, input: GiftBatchInput, plan: GiftBatchPlan, productId: string): PlaceOrderInput[] {
  return plan.recipients.map((r) => ({
    lines: [{ product_id: productId, variant_id: input.variant_id, qty: Number(input.qty), prep_option_id: input.prep_option_id }],
    customer_name: r.name,
    phone: account.phone,
    address: r.address,
    area_id: r.area_id!,
    delivery_date: r.delivery_date!,
    slot_id: r.slot_id!,
    payment_method: input.payment_method as PaymentMethod,
    customer_note: r.note,
    wa_opt_in: false,
    gift: { recipient_phone: r.phone, message: r.card, from: input.sender_name.trim() },
  }));
}
