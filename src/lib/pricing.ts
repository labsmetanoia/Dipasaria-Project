// Shared business rules. The browser uses these for live estimates; the memory adapter
// uses them as its authority; in production the SQL function place_order() re-implements
// the same rules so nothing from the browser is trusted.

import type {
  BusinessAccount,
  CartLine,
  ContractPrice,
  DeliveryArea,
  DeliverySlot,
  PrepOption,
  Product,
  Promo,
  Quote,
  Segment,
  Settings,
  Variant,
} from "./types";
import { addDays, isoWeekday, nowJakarta, parseTime, qtyUnit } from "./format";

export interface QuoteContext {
  settings: Settings;
  products: Product[];
  areas: DeliveryArea[];
  promos: Promo[];
  account: BusinessAccount | null;
  /** Jakarta "now" — ISO date + minutes of day */
  now: { date: string; minutesOfDay: number };
  /** true when the phone has never ordered before (for first-order promos); undefined = unknown */
  isFirstOrder?: boolean;
}

export function segmentOf(account: BusinessAccount | null): Segment {
  return account && account.status === "approved" ? "business" : "retail";
}

/**
 * The agreed price for this account and product size on a delivery date (latest start wins), or null.
 * Without a date, tomorrow's price is used (the usual delivery day). Mirrored in SQL place_order.
 */
export function contractPrice(variant: Pick<Variant, "id">, account: BusinessAccount | null, date?: string): ContractPrice | null {
  const list = account?.contract_prices;
  if (!list?.length) return null;
  const d = date ?? addDays(nowJakarta().date, 1);
  let best: ContractPrice | null = null;
  for (const c of list) {
    if (c.variant_id !== variant.id || c.starts_on > d || (c.ends_on && c.ends_on < d)) continue;
    if (!best || c.starts_on > best.starts_on) best = c;
  }
  return best;
}

export function unitPrice(variant: Variant, segment: Segment, account: BusinessAccount | null, date?: string): number {
  if (segment === "business") {
    const agreed = contractPrice(variant, account, date);
    if (agreed) return agreed.price;
    const base = variant.price_business;
    const disc = Math.round((account?.discount_pct ?? 0) * 100); // basis points, integer
    // Integer arithmetic so the result matches PostgreSQL's exact numeric rounding (no 13624.4999… drift).
    return Math.round((base * (10000 - disc)) / 10000);
  }
  return variant.price_retail;
}

/** Largest quantity (kg or units) accepted on one line; bigger orders go through WhatsApp. Mirrored in SQL place_order. */
export const MAX_LINE_QTY = 500;

/** Snap a quantity to the variant's step grid, in integer thousandths so it matches SQL exactly. */
export function roundQty(q: number, v: Pick<Variant, "min_qty" | "step_qty">): number {
  const qt = Math.round(q * 1000), min = Math.round(v.min_qty * 1000), step = Math.max(1, Math.round(v.step_qty * 1000));
  const steps = Math.round((qt - min) / step);
  return (min + Math.max(0, steps) * step) / 1000;
}

/** Line total in rupiah: price × quantity, computed in integer thousandths of a unit. */
export function lineTotal(price: number, qty: number): number {
  return Math.round((price * Math.round(qty * 1000)) / 1000);
}

export function lineKey(l: CartLine): string {
  return `${l.variant_id}|${l.prep_option_id ?? ""}`;
}

export function findVariant(products: Product[], variantId: string): { product: Product; variant: Variant } | null {
  for (const p of products) {
    const v = p.variants.find((x) => x.id === variantId);
    if (v) return { product: p, variant: v };
  }
  return null;
}

export function deliveryFee(area: DeliveryArea | null, subtotal: number, segment: Segment, settings: Settings): number {
  if (!area) return 0;
  const threshold = segment === "business" ? settings.free_delivery_business : settings.free_delivery_retail;
  return subtotal >= threshold ? 0 : area.fee;
}

export function validatePromo(
  promo: Promo | undefined,
  segment: Segment,
  subtotal: number,
  nowIso: string,
  isFirstOrder: boolean | undefined,
): { promo: Promo | null; error: string | null } {
  if (!promo) return { promo: null, error: "Kode promo tidak ditemukan. Periksa lagi kodenya." };
  if (!promo.is_active) return { promo: null, error: "Kode promo sudah tidak berlaku." };
  if (promo.segment !== "all" && promo.segment !== segment) return { promo: null, error: "Kode promo tidak berlaku untuk akun ini." };
  // Compare instants, not strings: admin dates carry "+07:00", server time is UTC ISO.
  const now = Date.parse(nowIso);
  if (promo.starts_at && now < Date.parse(promo.starts_at)) return { promo: null, error: "Promo ini belum dimulai." };
  if (promo.ends_at && now > Date.parse(promo.ends_at)) return { promo: null, error: "Promo ini sudah berakhir." };
  if (promo.quota !== null && promo.used_count >= promo.quota) return { promo: null, error: "Kuota promo sudah habis." };
  if (subtotal < promo.min_spend) return { promo: null, error: `Promo ini berlaku untuk pesanan minimal Rp${promo.min_spend.toLocaleString("id-ID")}.` };
  if (promo.first_order_only && isFirstOrder === false) return { promo: null, error: "Promo ini khusus untuk pesanan pertama." };
  return { promo, error: null };
}

export function promoDiscount(promo: Promo | null, subtotal: number, fee: number): { discount: number; feeAfter: number } {
  if (!promo) return { discount: 0, feeAfter: fee };
  if (promo.type === "percent") return { discount: Math.round((subtotal * promo.value) / 100), feeAfter: fee };
  if (promo.type === "fixed") return { discount: Math.min(promo.value, subtotal), feeAfter: fee };
  return { discount: 0, feeAfter: 0 };
}

export function quote(
  ctx: QuoteContext,
  input: { lines: CartLine[]; area_id?: string | null; promo_code?: string | null; delivery_date?: string | null },
): Quote {
  const segment = segmentOf(ctx.account);
  const errors: string[] = [];
  const lines: Quote["lines"] = [];
  let hasCatch = false;

  const used = new Map<string, number>(); // quantity already taken per variant, so two lines can't oversell one stock
  for (const l of input.lines) {
    const hit = findVariant(ctx.products, l.variant_id);
    if (!hit) {
      errors.push("Salah satu produk sudah tidak tersedia.");
      continue;
    }
    const { product, variant } = hit;
    if (!product.is_active || !variant.is_active) {
      errors.push(`${product.name} sudah tidak tersedia.`);
      continue;
    }
    if (!product.available_today) {
      errors.push(`${product.name} habis hari ini.`);
      continue;
    }
    if (variant.business_only && segment !== "business") {
      errors.push(`${product.name} (${variant.label}) khusus untuk akun bisnis.`);
      continue;
    }
    const raw = Number(l.qty);
    if (!Number.isFinite(raw) || raw <= 0) {
      errors.push(`${product.name}: jumlah tidak valid.`);
      continue;
    }
    if (raw > MAX_LINE_QTY) {
      errors.push(`${product.name}: maksimal ${qtyUnit(MAX_LINE_QTY, variant.unit)} per pesanan. Untuk jumlah lebih besar, hubungi kami melalui WhatsApp.`);
      continue;
    }
    const q = roundQty(raw, variant);
    if (q < variant.min_qty) {
      errors.push(`${product.name}: jumlah minimal ${qtyUnit(variant.min_qty, variant.unit)}.`);
      continue;
    }
    const already = used.get(variant.id) ?? 0;
    used.set(variant.id, already + q);
    if (variant.stock_qty !== null && already + q > variant.stock_qty) {
      errors.push(`${product.name} (${variant.label}): stok tersisa ${qtyUnit(variant.stock_qty, variant.unit)}.`);
      continue;
    }
    let prep: PrepOption | null = null;
    if (l.prep_option_id) {
      prep = product.prep_options.find((p) => p.id === l.prep_option_id) ?? null;
      if (!prep) errors.push(`${product.name}: cara penyiapan tidak tersedia. Pilih cara penyiapan lain.`);
    }
    const price = unitPrice(variant, segment, ctx.account, input.delivery_date ?? undefined) + (prep?.surcharge ?? 0);
    if (product.is_catch_weight) hasCatch = true;
    lines.push({ key: lineKey(l), product, variant, prep, qty: q, unit_price: price, line_total: lineTotal(price, q) });
  }

  const subtotal = lines.reduce((s, l) => s + l.line_total, 0);
  const minOrder = segment === "business" ? ctx.settings.min_order_business : ctx.settings.min_order_retail;
  const area = ctx.areas.find((a) => a.id === input.area_id && a.is_active) ?? null;
  const fee = deliveryFee(area, subtotal, segment, ctx.settings);

  let promo: Promo | null = null;
  let promoError: string | null = null;
  if (input.promo_code && input.promo_code.trim()) {
    const code = input.promo_code.trim().toUpperCase();
    const found = ctx.promos.find((p) => p.code.toUpperCase() === code);
    const nowIso = new Date().toISOString();
    const res = validatePromo(found, segment, subtotal, nowIso, ctx.isFirstOrder);
    promo = res.promo;
    promoError = res.error;
  }
  const { discount, feeAfter } = promoDiscount(promo, subtotal, fee);
  const total = Math.max(0, subtotal - discount + feeAfter);

  return {
    segment,
    lines,
    subtotal,
    discount,
    delivery_fee: feeAfter,
    total,
    min_order: minOrder,
    min_order_met: subtotal >= minOrder,
    has_catch_weight: hasCatch,
    promo,
    promo_error: promoError,
    errors,
  };
}

/** Delivery dates a customer may pick right now: from tomorrow (if before cut-off) up to max_days_ahead. */
export function availableDates(settings: Settings, now: { date: string; minutesOfDay: number }): string[] {
  const cutoff = parseTime(settings.cutoff_time);
  const firstOffset = now.minutesOfDay < cutoff ? 1 : 2;
  const dates: string[] = [];
  const closed = settings.closed_weekdays ?? [];
  for (let i = firstOffset; i <= settings.max_days_ahead; i++) {
    const d = addDays(now.date, i);
    if (!closed.includes(isoWeekday(d))) dates.push(d); // weekdays without deliveries (Pengaturan) are never offered
  }
  return dates;
}

export function slotsForSegment(slots: DeliverySlot[], segment: Segment): DeliverySlot[] {
  return slots.filter((s) => s.is_active && (s.segment === "all" || s.segment === segment)).sort((a, b) => a.sort - b.sort);
}

export function minutesToCutoff(settings: Settings, now: { minutesOfDay: number }): number {
  return parseTime(settings.cutoff_time) - now.minutesOfDay;
}
