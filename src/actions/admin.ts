"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getRepo } from "@/lib/data";
import { adminLogin, adminLogout, getPrincipal, ownerStartEnroll, ownerVerifyCode, type Principal } from "@/lib/auth";
import { allow, clientIp, TOO_MANY } from "@/lib/guard";
import { can, type Cap } from "@/lib/roles";
import { logActivity } from "@/lib/activity";
import type { BusinessAccount, Campaign, Quotation, Refund, SupplierDocument, DeliveryArea, DeliverySlot, Order, OrderStatus, PaymentStatus, PrepOption, Product, Promo, Settings, Variant } from "@/lib/types";
import { runStandingOrders, type RunOutcome } from "@/lib/standing";
import type { StandingOrder } from "@/lib/types";
import { expireIfDue } from "@/lib/expiry";
import { cancelOpenAtGateway, syncPayment } from "@/lib/payments/service";
import { notify, deliver, waApiEnabled, notifyRestock } from "@/lib/notify/service";
import type { Purchase } from "@/lib/types";
import { nowJakarta, rupiah } from "@/lib/format";
import { after } from "next/server";
import { cleanNpwp, npwpError } from "@/lib/sales";
import { quoteUrl } from "@/lib/quoteLink";
import { bandBreakError, bandEnd, bandUntil, priceChangeError, type PriceChange } from "@/lib/dailyPrice";
import { fromDataUrl, sniffMime } from "@/lib/lots";
import { putFile, removeFile } from "@/lib/media";
import { buildBrief } from "@/lib/brief";
import { alert } from "@/lib/monitor";
import { cleanChannels } from "@/lib/notify/channels";
import { gradeMinimumError } from "@/lib/orderRules";
import { randomUUID } from "node:crypto";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

/** The signed-in back-office user, who must hold `cap` (null: owner only). Pages hide what a role cannot do; this is the check that counts. */
async function guard(cap: Cap | null): Promise<Principal> {
  const p = await getPrincipal();
  if (!p || !can(p.role, cap)) throw new Error("Tidak berwenang.");
  return p;
}

/** Changed fields as [before, after], for the activity log. */
function changes<T extends object>(before: T, patch: Partial<T>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(patch) as Array<keyof T>) if (JSON.stringify(before[k]) !== JSON.stringify(patch[k])) out[String(k)] = [before[k], patch[k]];
  return out;
}

function wrap<T>(r: { ok: true; data: T } | { ok: false; error: string }): ActionResult<T> {
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: r.error };
}

export async function adminLoginAction(_prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  if (!(await allow("login", await clientIp()))) return { error: TOO_MANY };
  const r = await adminLogin(email, password);
  if (!r.ok) return { error: r.error };
  // With Supabase the password is only the first step: the login page then shows the code (or the app setup).
  redirect(r.next === "in" ? "/admin" : "/admin/login");
}

/** Owner's second step: the 6-digit code from the authenticator app (`factorId` only while setting the app up). */
export async function ownerCodeAction(code: string, factorId?: string): Promise<ActionResult> {
  if (!(await allow("otpVerify", await clientIp()))) return { ok: false, error: TOO_MANY };
  const r = await ownerVerifyCode(String(code ?? "").trim(), factorId ? String(factorId) : undefined);
  if (!r.ok) return r;
  await logActivity(r.principal, factorId ? "owner.2fa_enrolled" : "owner.login", r.principal.name);
  return { ok: true, data: undefined };
}

/** Starts setting up an authenticator app for an owner who has none yet (right after the password). */
export async function ownerEnrollAction(): Promise<ActionResult<{ factorId: string; qr: string; secret: string }>> {
  const r = await ownerStartEnroll();
  return r.ok ? { ok: true, data: { factorId: r.factorId, qr: r.qr, secret: r.secret } } : r;
}

export async function adminLogoutAction() {
  await adminLogout();
  redirect("/admin/login");
}

// ---- orders ----
export async function setOrderStatusAction(id: string, status: OrderStatus, note?: string) {
  const me = await guard("orders");
  if (status === "cancelled" && !can(me.role, "payments")) return wrap<Order>({ ok: false, error: "Hanya pemilik atau bagian keuangan yang dapat membatalkan pesanan, karena pembayaran pelanggan ikut diurus." });
  const repo = await getRepo();
  const open = status === "cancelled" ? await repo.listPayments(id) : [];
  const r = await repo.updateOrderStatus(id, status, note);
  if (r.ok) await cancelOpenAtGateway(open);
  if (r.ok) await logActivity(me, status === "cancelled" ? "order.cancel" : "order.status", r.data.code, { status, note: note || undefined });
  if (r.ok && status === "delivering") { const o = r.data; after(() => notify(o, "delivering")); }
  if (r.ok && status === "cancelled") { const o = r.data; after(() => notify(o, "cancelled", { reason: "dibatalkan oleh tim Dipasaria; kami akan menghubungi Anda bila perlu" })); }
  revalidatePath("/admin", "layout");
  return wrap(r);
}

export async function weighOrderAction(id: string, items: Array<{ item_id: string; qty_final: number }>) {
  const me = await guard("weigh");
  const repo = await getRepo();
  const open = await repo.listPayments(id);
  const r = await repo.weighOrder(id, items);
  if (r.ok) await logActivity(me, "order.weigh", r.data.code, { total_final: r.data.total_final });
  if (r.ok) await cancelOpenAtGateway(open); // a QR for the old amount must not be paid
  // final invoice once per amount (re-weighing to a different total sends a corrected one)
  if (r.ok && r.data.has_catch_weight) { const o = r.data; after(() => notify(o, "invoice", { dedupe: String(o.total_final) })); }
  revalidatePath("/admin", "layout");
  return wrap(r);
}

export async function setPaymentStatusAction(id: string, status: PaymentStatus) {
  const me = await guard("payments");
  const r = await (await getRepo()).setPaymentStatus(id, status);
  if (r.ok) await logActivity(me, "order.payment", r.data.code, { status });
  if (r.ok && status === "paid") { const o = r.data; after(() => notify(o, "paid")); }
  revalidatePath("/admin", "layout");
  return wrap(r);
}

/** Give an unpaid household order 2 more hours, or switch its automatic cancellation off. */
export async function setOrderPayByAction(id: string, mode: "extend" | "off"): Promise<ActionResult<Order>> {
  const me = await guard("payments");
  const repo = await getRepo();
  const o = await repo.getOrder(id);
  if (!o) return { ok: false, error: "Pesanan tidak ditemukan." };
  const base = Math.max(Date.now(), o.pay_by ? Date.parse(o.pay_by) : 0);
  const r = await repo.setOrderPayBy(id, mode === "off" ? null : new Date(base + 2 * 3600_000).toISOString());
  if (r.ok) await logActivity(me, "order.pay_by", r.data.code, { mode, pay_by: r.data.pay_by });
  revalidatePath("/admin", "layout");
  return wrap(r);
}

export async function updateInternalNoteAction(id: string, note: string) {
  await guard("orders");
  const r = await (await getRepo()).updateOrderInternalNote(id, note);
  return wrap(r);
}

// ---- accounts ----
export async function approveAccountAction(id: string, patch: { discount_pct: number; payment_terms: BusinessAccount["payment_terms"]; allow_cod: boolean; preferred_slot_id?: string | null }) {
  const me = await guard("customers");
  const r = await (await getRepo()).approveAccount(id, patch);
  if (r.ok) await logActivity(me, "account.approve", r.data.business_name, patch);
  revalidatePath("/admin/pelanggan");
  return wrap(r);
}

export async function rejectAccountAction(id: string) {
  const me = await guard("customers");
  const r = await (await getRepo()).rejectAccount(id);
  if (r.ok) await logActivity(me, "account.reject", r.data.business_name);
  revalidatePath("/admin/pelanggan");
  revalidatePath("/admin");
  return wrap(r);
}

export async function updateAccountAction(id: string, patch: Partial<BusinessAccount>) {
  const me = await guard("customers");
  if (patch.npwp !== undefined) {
    const e = npwpError(patch.npwp);
    if (e) return wrap<BusinessAccount>({ ok: false, error: e });
    patch = { ...patch, npwp: cleanNpwp(patch.npwp) };
  }
  for (const k of ["tax_name", "tax_address"] as const) if (patch[k] !== undefined) patch = { ...patch, [k]: String(patch[k] ?? "").trim().slice(0, 200) || null };
  const r = await (await getRepo()).updateAccount(id, patch);
  if (r.ok) await logActivity(me, "account.update", r.data.business_name, { fields: Object.keys(patch) });
  revalidatePath("/admin/pelanggan");
  return wrap(r);
}

export async function regenerateCodeAction(id: string) {
  const me = await guard("customers");
  const r = await (await getRepo()).regenerateAccessCode(id);
  if (r.ok) await logActivity(me, "account.code", r.data.business_name);
  revalidatePath("/admin/pelanggan");
  return wrap(r);
}

// ---- catalogue ----
export async function updateVariantAction(id: string, patch: Partial<Variant>) {
  const me = await guard("catalogue");
  const repo = await getRepo();
  const before = (await repo.getProducts({ includeInactive: true })).find((p) => p.variants.some((v) => v.id === id));
  const wasOut = before?.variants.find((v) => v.id === id)?.stock_qty === 0;
  const current = before?.variants.find((v) => v.id === id);
  if (current) {
    const gradeErr = gradeMinimumError({ ...current, ...patch, min_qty: Number(patch.min_qty ?? current.min_qty), step_qty: Number(patch.step_qty ?? current.step_qty) });
    if (gradeErr) return wrap<Variant>({ ok: false, error: gradeErr });
  }
  const r = await repo.updateVariant(id, patch);
  const old = before?.variants.find((v) => v.id === id);
  if (r.ok && before && old) await logActivity(me, "variant.update", `${before.name} ${old.label}`, changes(old, patch));
  // stock back from zero: tell the customers who asked to be told ("Kabari saya")
  if (r.ok && before && wasOut && patch.stock_qty !== undefined && (patch.stock_qty === null || Number(patch.stock_qty) > 0) && before.available_today) {
    const p = before;
    after(() => notifyRestock({ id: p.id, name: p.name, slug: p.slug }));
  }
  revalidatePath("/", "layout");
  return wrap(r);
}

export async function createVariantAction(v: Omit<Variant, "id">) {
  const me = await guard("catalogue");
  const gradeErr = gradeMinimumError({ ...v, min_qty: Number(v.min_qty), step_qty: Number(v.step_qty) });
  if (gradeErr) return wrap<Variant>({ ok: false, error: gradeErr });
  const r = await (await getRepo()).createVariant(v);
  if (r.ok) await logActivity(me, "variant.create", v.label, { product_id: v.product_id, price_retail: v.price_retail, price_business: v.price_business });
  revalidatePath("/", "layout");
  return wrap(r);
}

export async function setAvailabilityAction(productId: string, available: boolean) {
  const me = await guard("catalogue");
  const repo = await getRepo();
  const r = await repo.setProductAvailability(productId, available);
  if (r.ok) await logActivity(me, "product.availability", productId, { available });
  if (r.ok && available) {
    const p = (await repo.getProducts({ includeInactive: true })).find((x) => x.id === productId);
    if (p && p.variants.some((v) => v.is_active && v.stock_qty !== 0)) after(() => notifyRestock({ id: p.id, name: p.name, slug: p.slug }));
  }
  revalidatePath("/", "layout");
  return wrap(r);
}

export async function upsertProductAction(p: Omit<Product, "variants" | "prep_options">) {
  const me = await guard("catalogue");
  // a pre-order is paid in advance, so its products have a price known at checkout (products_campaign_fixed_price)
  if (p.campaign_id && p.is_catch_weight) return wrap<Product>({ ok: false, error: "Produk pre-order harus berharga tetap (bukan produk timbang) agar dapat dibayar di muka." });
  const r = await (await getRepo()).upsertProduct({ ...p, campaign_id: p.campaign_id || null });
  if (r.ok) await logActivity(me, "product.save", p.name, { id: p.id || undefined, is_active: p.is_active });
  revalidatePath("/", "layout");
  return wrap(r);
}

export async function upsertPrepOptionAction(p: PrepOption) {
  await guard("catalogue");
  const r = await (await getRepo()).upsertPrepOption(p);
  revalidatePath("/", "layout");
  return wrap(r);
}

export async function deletePrepOptionAction(id: string) {
  await guard("catalogue");
  const r = await (await getRepo()).deletePrepOption(id);
  revalidatePath("/", "layout");
  return wrap(r);
}

// ---- promos, settings, delivery ----
export async function upsertPromoAction(p: Promo) {
  const me = await guard("catalogue");
  const r = await (await getRepo()).upsertPromo(p);
  if (r.ok) await logActivity(me, "promo.save", p.code, { value: p.value, type: p.type, is_active: p.is_active });
  revalidatePath("/admin/promo");
  return wrap(r);
}

export async function deletePromoAction(id: string) {
  const me = await guard("catalogue");
  const r = await (await getRepo()).deletePromo(id);
  if (r.ok) await logActivity(me, "promo.delete", id);
  revalidatePath("/admin/promo");
  return wrap(r);
}

export async function updateSettingsAction(patch: Partial<Settings>) {
  const me = await guard(null);
  if (patch.cutoff_time !== undefined) {
    // "20.00" is how times are written on the site; the database needs "20:00" (a wrong format would stop every checkout)
    const t = String(patch.cutoff_time).trim().replace(".", ":");
    const m = t.match(/^(\d{1,2}):(\d{2})$/);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return wrap({ ok: false as const, error: "Isi batas pesan dengan jam, misalnya 20.00." });
    patch = { ...patch, cutoff_time: `${m[1].padStart(2, "0")}:${m[2]}` };
  }
  for (const k of ["min_order_retail", "min_order_business", "free_delivery_retail", "free_delivery_business", "catch_weight_buffer_pct", "max_days_ahead", "intel_transport_per_kg"] as const) {
    if (patch[k] !== undefined && (!Number.isFinite(Number(patch[k])) || Number(patch[k]) < 0)) return wrap({ ok: false as const, error: "Angka di pengaturan tidak boleh negatif." });
  }
  if (patch.max_days_ahead !== undefined && (Number(patch.max_days_ahead) < 1 || Number(patch.max_days_ahead) > 30)) return wrap({ ok: false as const, error: "Maksimal hari pemesanan ke depan harus 1–30 hari." });
  if (patch.wa_events !== undefined) {
    const allowed = ["received", "invoice", "paid", "delivering", "reminder", "cancelled", "standing", "delivered", "claim", "restock"];
    patch = { ...patch, wa_events: (Array.isArray(patch.wa_events) ? patch.wa_events : []).filter((k) => allowed.includes(k)) };
  }
  if (patch.payment_window_minutes !== undefined) {
    const m = Math.round(Number(patch.payment_window_minutes));
    if (!Number.isFinite(m) || m < 0 || m > 10080) return wrap({ ok: false as const, error: "Batas waktu pembayaran harus 0–10.080 menit (0 = tidak dibatalkan otomatis)." });
    patch = { ...patch, payment_window_minutes: m };
  }
  if (patch.npwp !== undefined) {
    const e = npwpError(patch.npwp);
    if (e) return wrap({ ok: false as const, error: e });
    patch = { ...patch, npwp: cleanNpwp(patch.npwp) };
  }
  for (const k of ["target_margin_retail", "target_margin_business"] as const) {
    if (patch[k] === undefined) continue;
    const m = Number(patch[k]);
    if (!Number.isFinite(m) || m < 0 || m > 80) return wrap({ ok: false as const, error: "Target margin harus 0–80%." });
    patch = { ...patch, [k]: Math.round(m * 10) / 10 };
  }
  if (patch.price_band_buffer !== undefined) {
    const m = Number(patch.price_band_buffer);
    if (!Number.isFinite(m) || m < 0 || m > 20) return wrap({ ok: false as const, error: "Cadangan margin harga mingguan harus 0–20 poin persen." });
    patch = { ...patch, price_band_buffer: Math.round(m * 10) / 10 };
  }
  if (patch.legal_name !== undefined) patch = { ...patch, legal_name: String(patch.legal_name ?? "").trim().slice(0, 120) || null };
  if (patch.nib !== undefined) {
    const n = String(patch.nib ?? "").replace(/\D/g, "");
    if (n && n.length !== 13) return wrap({ ok: false as const, error: "NIB harus 13 angka." });
    patch = { ...patch, nib: n || null };
  }
  if (patch.legal_address !== undefined) patch = { ...patch, legal_address: String(patch.legal_address ?? "").trim().slice(0, 300) || null };
  if (patch.closed_weekdays !== undefined) {
    const days = [...new Set((Array.isArray(patch.closed_weekdays) ? patch.closed_weekdays : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort();
    if (days.length >= 7) return wrap({ ok: false as const, error: "Minimal satu hari harus tetap buka untuk pengiriman." });
    patch = { ...patch, closed_weekdays: days };
  }
  if (patch.notify_channels !== undefined) patch = { ...patch, notify_channels: cleanChannels(patch.notify_channels) };
  if (patch.wa_cost_idr !== undefined) {
    const c = Math.round(Number(patch.wa_cost_idr));
    if (!Number.isFinite(c) || c < 0 || c > 100000) return wrap({ ok: false as const, error: "Biaya per pesan WhatsApp harus Rp0–Rp100.000." });
    patch = { ...patch, wa_cost_idr: c };
  }
  if (patch.terms_grace_days !== undefined) {
    const g = Math.round(Number(patch.terms_grace_days));
    if (!Number.isFinite(g) || g < 0 || g > 60) return wrap({ ok: false as const, error: "Toleransi jatuh tempo harus 0–60 hari." });
    patch = { ...patch, terms_grace_days: g };
  }
  const repo = await getRepo();
  const prev = await repo.getSettings();
  const r = await repo.updateSettings(patch);
  if (r.ok) await logActivity(me, "settings.update", "Pengaturan", changes(prev, patch));
  revalidatePath("/", "layout");
  return wrap(r);
}

export async function upsertAreaAction(a: DeliveryArea) {
  const me = await guard(null);
  // a shared drop point (apartment tower, office lobby) needs its building address before it can be switched on
  const drop = a.drop_address === null || a.drop_address === undefined ? null : String(a.drop_address).trim().slice(0, 300);
  if (drop !== null && a.is_active && drop.length < 5) return wrap<DeliveryArea>({ ok: false, error: "Isi alamat gedung titik antar bersama sebelum mengaktifkannya." });
  const r = await (await getRepo()).upsertArea({ ...a, drop_address: drop });
  if (r.ok) await logActivity(me, "area.save", a.name, { fee: a.fee, active: a.is_active, ...(drop !== null ? { drop_address: drop } : {}) });
  revalidatePath("/", "layout");
  return wrap(r);
}

export async function upsertSlotAction(s: DeliverySlot) {
  const me = await guard(null);
  const r = await (await getRepo()).upsertSlot(s);
  if (r.ok) await logActivity(me, "slot.save", s.label, { active: s.is_active });
  revalidatePath("/", "layout");
  return wrap(r);
}

/** Ask the gateway about this order's open QR codes (in case a notification was missed). */
export async function syncPaymentsAction(orderId: string): Promise<ActionResult<Order>> {
  await guard("payments");
  const repo = await getRepo();
  for (const p of await repo.listPayments(orderId)) await syncPayment(p, true);
  revalidatePath("/admin", "layout");
  const o = await repo.getOrder(orderId);
  return o ? { ok: true, data: o } : { ok: false, error: "Pesanan tidak ditemukan." };
}

// ---------- Delivery mode ----------

/** Proof of delivery: completes the order and tells the customer (with the guarantee link). */
export async function markDeliveredAction(id: string, note: string, cod: number | null): Promise<ActionResult<Order>> {
  const me = await guard("delivery");
  const cash = cod === null || cod === undefined || String(cod).trim() === "" ? null : Math.round(Number(cod));
  if (cash !== null && !Number.isFinite(cash)) return { ok: false, error: "Jumlah uang tunai tidak valid." };
  const r = await (await getRepo()).markDelivered(String(id), typeof note === "string" ? note : null, cash);
  if (r.ok) await logActivity(me, "order.delivered", r.data.code, { cod: cash ?? undefined });
  if (r.ok) { const o = r.data; after(() => notify(o, "delivered")); }
  revalidatePath("/admin", "layout");
  return wrap(r);
}

/** Could not deliver: noted on the order (it stays out for delivery, to be retried or cancelled). */
export async function deliveryFailedAction(id: string, reason: string): Promise<ActionResult<Order>> {
  const me = await guard("delivery");
  const repo = await getRepo();
  const o = await repo.getOrder(String(id));
  if (!o) return { ok: false, error: "Pesanan tidak ditemukan." };
  const why = String(reason ?? "").trim().slice(0, 200) || "tanpa keterangan";
  const stamp = new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
  const r = await repo.updateOrderInternalNote(o.id, [o.internal_note, `[Antar ${stamp}] Gagal: ${why}`].filter(Boolean).join("\n"));
  if (r.ok) await logActivity(me, "order.failed", o.code, { reason: why });
  revalidatePath("/admin", "layout");
  return wrap(r);
}

// ---------- Freshness-guarantee claims ----------

const DECISION_TEXT = { replace: "kami ganti pada pengiriman berikutnya", refund: "dana Anda kami kembalikan", declined: "belum dapat kami ganti" } as const;

export async function resolveClaimAction(id: string, status: "replace" | "refund" | "declined", note: string, refund: number | null): Promise<ActionResult<null>> {
  const me = await guard("payments");
  if (!["replace", "refund", "declined"].includes(status)) return { ok: false, error: "Keputusan tidak valid." };
  const amount = status === "refund" ? Math.round(Number(refund)) : null;
  const text = String(note ?? "").trim().slice(0, 500);
  const r = await (await getRepo()).resolveClaim(String(id), status, text, amount);
  if (!r.ok) return { ok: false, error: r.error };
  await logActivity(me, "claim.resolve", String(id), { status, refund: amount ?? undefined });
  const decision = `${DECISION_TEXT[status]}${status === "refund" && amount ? ` (${rupiah(amount)})` : ""}${text ? `. ${text}` : ""}`;
  const orderId = r.data;
  after(() => notify(orderId, "claim", { decision, dedupe: String(id) }));
  revalidatePath("/admin", "layout");
  return { ok: true, data: null };
}

// ---------- Dawn buying log ----------

export async function addPurchaseAction(p: Omit<Purchase, "id" | "created_at">): Promise<ActionResult<Purchase>> {
  const me = await guard("packing");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p?.delivery_date))) return { ok: false, error: "Tanggal tidak valid." };
  if (!["purchase", "leftover", "waste"].includes(p.kind)) return { ok: false, error: "Jenis catatan tidak valid." };
  const qty = Number(p.qty), cost = p.kind === "purchase" ? Math.round(Number(p.total_cost)) : 0;
  if (!(qty > 0) || qty > 10000) return { ok: false, error: "Isi jumlah lebih dari 0." };
  if (!Number.isFinite(cost) || cost < 0) return { ok: false, error: "Harga tidak valid." };
  const r = await (await getRepo()).addPurchase({ delivery_date: p.delivery_date, product_id: String(p.product_id), kind: p.kind, qty, unit: String(p.unit).slice(0, 20), total_cost: cost, supplier: String(p.supplier ?? "").trim().slice(0, 80), note: String(p.note ?? "").trim().slice(0, 200) });
  if (r.ok) await logActivity(me, "purchase.add", r.data.lot_code || r.data.product_id, { kind: r.data.kind, qty: r.data.qty, total_cost: r.data.total_cost, supplier: r.data.supplier });
  revalidatePath("/admin/belanja-subuh");
  return wrap(r);
}

export async function deletePurchaseAction(id: string): Promise<ActionResult<null>> {
  const me = await guard("packing");
  await (await getRepo()).deletePurchase(String(id));
  await logActivity(me, "purchase.delete", String(id));
  revalidatePath("/admin/belanja-subuh");
  return { ok: true, data: null };
}

// ---------- WhatsApp outbox ----------

/** Send a failed message again through the API. */
export async function resendWaAction(id: string): Promise<ActionResult<null>> {
  await guard("messages");
  const repo = await getRepo();
  const m = await repo.getWa(id);
  if (!m) return { ok: false, error: "Pesan tidak ditemukan." };
  if (!waApiEnabled()) return { ok: false, error: "API WhatsApp belum diatur. Kirim manual dengan tombol WhatsApp." };
  await repo.updateWa(id, { status: "failed", attempts: 0 }); // a manual resend starts a fresh round of attempts
  const r = await deliver({ ...m, status: "failed", attempts: 0 });
  revalidatePath("/admin", "layout");
  return r.status === "sent" ? { ok: true, data: null } : { ok: false, error: r.error ?? "Gagal mengirim." };
}

/** The owner sent this message by hand (wa.me): record it so the queue is clear. */
export async function markWaSentAction(id: string): Promise<ActionResult<null>> {
  await guard("messages");
  await (await getRepo()).updateWa(id, { status: "sent", provider_id: "manual", sent_at: new Date().toISOString(), error: null });
  revalidatePath("/admin", "layout");
  return { ok: true, data: null };
}

// ---------- System ----------

export async function resolveErrorsAction(fingerprints: string[] | "all"): Promise<ActionResult<null>> {
  await guard(null);
  await (await getRepo()).resolveErrors(fingerprints === "all" ? "all" : fingerprints.filter((f) => typeof f === "string").slice(0, 200));
  revalidatePath("/admin", "layout");
  return { ok: true, data: null };
}

export async function runExpiryNowAction(): Promise<ActionResult<number>> {
  await guard(null);
  const n = await expireIfDue("force");
  revalidatePath("/admin", "layout");
  return { ok: true, data: n };
}

// ---------- Trader's-pick boxes ----------

export async function setWeeklyContentsAction(productId: string, text: string, textEn: string): Promise<ActionResult> {
  await guard("packing");
  const id = String(text ?? "").trim().slice(0, 400);
  const en = String(textEn ?? "").trim().slice(0, 400) || null;
  const r = await (await getRepo()).setWeeklyContents(String(productId), id, en);
  revalidatePath("/admin/belanja-subuh");
  revalidatePath("/belanja", "layout");
  return wrap(r);
}

// ---------- Morning brief ----------

/** Send the morning brief for a delivery date to the alert chat now (the same text the 02.00 job sends). */
export async function sendBriefAction(date: string): Promise<ActionResult<{ sent: boolean }>> {
  await guard(null);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return { ok: false, error: "Tanggal tidak valid." };
  if (!process.env.ALERT_WEBHOOK_URL) return { ok: false, error: "Chat peringatan belum diatur. Isi ALERT_WEBHOOK_URL (lihat README, bagian Protection and monitoring)." };
  const brief = await buildBrief(await getRepo(), date);
  await alert(brief.text);
  return { ok: true, data: { sent: true } };
}

// ---------- Standing orders ----------

export async function runStandingOrdersAction(date: string): Promise<ActionResult<RunOutcome[]>> {
  await guard(null);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Tanggal tidak valid." };
  const out = await runStandingOrders(await getRepo(), date);
  for (const o of out) if (o.status === "placed" && o.order_id) await notify(o.order_id, "standing", { missing: o.missing });
  revalidatePath("/admin/rutin");
  revalidatePath("/admin/pesanan");
  return { ok: true, data: out };
}

export async function adminSetStandingStatusAction(id: string, status: StandingOrder["status"]): Promise<ActionResult<StandingOrder>> {
  await guard("customers");
  const r = await (await getRepo()).setStandingOrderStatus(id, status);
  revalidatePath("/admin/rutin");
  return wrap(r);
}

// ---- seasonal pre-orders ----
export async function saveCampaignAction(c: Omit<Campaign, "id" | "created_at"> & { id?: string }) {
  const me = await guard("catalogue");
  const clean = {
    ...c, slug: c.slug.trim().toLowerCase(), name: c.name.trim(), name_en: c.name_en?.trim() || null,
    intro: (c.intro ?? "").trim().slice(0, 1000), intro_en: c.intro_en?.trim().slice(0, 1000) || null, image_url: c.image_url?.trim() || null,
  };
  const r = await (await getRepo()).saveCampaign(clean);
  if (r.ok) await logActivity(me, "campaign.save", clean.name, { is_active: clean.is_active, order_by: clean.order_by });
  revalidatePath("/", "layout");
  return wrap(r);
}

// ---- refunds ----
export async function recordRefundAction(orderId: string, r: { amount: number; refunded_on: string; method: Refund["method"]; reference: string; note: string; proof: string | null; claim_id: string | null }) {
  const me = await guard("payments");
  const res = await (await getRepo()).recordRefund(orderId, { ...r, amount: Math.round(Number(r.amount)), reference: String(r.reference ?? ""), note: String(r.note ?? ""), proof: r.proof || null, claim_id: r.claim_id || null });
  if (res.ok) await logActivity(me, "order.refund", orderId, { amount: Math.round(Number(r.amount)), method: r.method, reference: r.reference || undefined });
  revalidatePath(`/admin/pesanan/${orderId}`);
  return wrap(res);
}

// ---- quotations (restaurant sales kit) ----
export async function saveQuoteAction(q: Omit<Quotation, "id" | "code" | "status" | "accepted_at" | "accepted_name" | "created_at"> & { id?: string }) {
  const me = await guard("finance");
  const r = await (await getRepo()).saveQuote({ ...q, lines: (q.lines ?? []).map((l) => ({ variant_id: String(l.variant_id), price: Math.round(Number(l.price)), note: String(l.note ?? "").slice(0, 120) })) });
  if (r.ok) await logActivity(me, "quote.save", r.data.code, { lines: r.data.lines.length });
  revalidatePath("/admin/penawaran");
  return wrap(r);
}

/** "sent" returns the signed link to share; "draft" takes a quotation back for editing; "declined" closes it. */
export async function setQuoteStatusAction(id: string, status: "draft" | "sent" | "declined") {
  const me = await guard("finance");
  if (!["draft", "sent", "declined"].includes(status)) return wrap<{ quote: Quotation; link: string }>({ ok: false, error: "Status tidak valid." });
  const r = await (await getRepo()).setQuoteStatus(id, status);
  if (r.ok) await logActivity(me, "quote.status", r.data.code, { status });
  revalidatePath("/admin/penawaran");
  return wrap(r.ok ? { ok: true as const, data: { quote: r.data, link: quoteUrl(id) } } : r);
}

// ---- daily prices (Harga hari ini) ----
/** Save the costs and prices the owner confirmed on Harga hari ini. Each size is checked; nothing is saved if one is invalid.
 *  A restaurant price fixed for the week (a band) changes or ends early only with a reason, which is logged. */
export async function applyDailyPricesAction(changes: PriceChange[], reason = "") {
  const me = await guard("catalogue");
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > 300) return wrap<number>({ ok: false, error: "Tidak ada perubahan untuk disimpan." });
  const why = String(reason ?? "").trim().slice(0, 200);
  const today = nowJakarta().date;
  const repo = await getRepo();
  const products = await repo.getProducts({ includeInactive: true, includeCost: true });
  const clean: PriceChange[] = [];
  for (const raw of changes) {
    const c: PriceChange = { variant_id: String(raw.variant_id), cost: Math.round(Number(raw.cost)), price_retail: Math.round(Number(raw.price_retail)), price_business: Math.round(Number(raw.price_business)), ...(typeof raw.lock === "boolean" ? { lock: raw.lock } : {}) };
    const p = products.find((x) => x.variants.some((v) => v.id === c.variant_id));
    const v = p?.variants.find((x) => x.id === c.variant_id);
    if (!p || !v) return wrap<number>({ ok: false, error: "Salah satu produk tidak ditemukan." });
    const name = `${p.name} ${v.label}`;
    const e = priceChangeError(c, { business_only: v.business_only, name }) ?? bandBreakError(c, { ...v, name }, today, why);
    if (e) return wrap<number>({ ok: false, error: e });
    clean.push(c);
  }
  const log: Array<Record<string, unknown>> = [];
  const broken: string[] = [];
  const until = bandEnd(today);
  for (const c of clean) {
    const p = products.find((x) => x.variants.some((v) => v.id === c.variant_id))!, v = p.variants.find((x) => x.id === c.variant_id)!;
    const was = bandUntil(v, today);
    // a new band runs to the end of this week; keeping a band (lock absent or true while one runs) keeps its end date
    const next = c.lock === false ? null : c.lock === true ? (was ?? until) : (v.business_price_until ?? null);
    if (was && (c.price_business !== v.price_business || c.lock === false)) broken.push(`${p.name} ${v.label}`);
    log.push({ size: `${p.name} ${v.label}`, cost: [v.cost, c.cost], price_retail: [v.price_retail, c.price_retail], price_business: [v.price_business, c.price_business], ...(next !== (v.business_price_until ?? null) ? { band: [v.business_price_until ?? null, next] } : {}) });
    const r = await repo.updateVariant(c.variant_id, { cost: c.cost, price_retail: c.price_retail, price_business: c.price_business, business_price_until: next });
    if (!r.ok) return wrap<number>({ ok: false, error: r.error });
  }
  await logActivity(me, "prices.daily", `${clean.length} ukuran`, { changes: log });
  if (broken.length) await logActivity(me, "prices.band_break", broken.join(", "), { reason: why, sizes: broken });
  revalidatePath("/", "layout");
  return wrap<number>({ ok: true, data: clean.length });
}

// ---- lot records ----
const rand = () => Math.random().toString(36).slice(2, 8);

/** A photo of a lot (a JPEG from the browser, about 200 KB), stored publicly and shown on the product page that day. */
export async function uploadLotPhotoAction(purchaseId: string, date: string, dataUrl: string): Promise<ActionResult<Purchase>> {
  await guard("packing");
  const repo = await getRepo();
  const p = (await repo.listPurchases({ date: String(date) })).find((x) => x.id === purchaseId && x.kind === "purchase");
  if (!p || !p.lot_code) return { ok: false, error: "Catatan pembelian tidak ditemukan." };
  const bytes = fromDataUrl(dataUrl, 900_000);
  const mime = bytes ? sniffMime(bytes) : null;
  if (!bytes || !mime || mime === "application/pdf") return { ok: false, error: "Foto tidak dapat dibaca. Coba foto lain." };
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const file = await putFile("lot-photos", `${p.delivery_date}/${p.lot_code}-${rand()}.${ext}`, bytes, mime);
  const r = await repo.setPurchasePhoto(p.id, file.url!, file.path);
  if (p.photo_path) await removeFile("lot-photos", p.photo_path).catch(() => undefined);
  revalidatePath("/admin/belanja-subuh");
  return wrap(r);
}

/**
 * Photo of an order line on the scale, taken when weighing (or null to remove it). Stored in the public photo bucket
 * under a random name nobody can guess, and shown to the customer next to the weight on the order page (which needs the
 * order code and their phone number) and referenced in the final-invoice message.
 */
export async function uploadItemPhotoAction(orderId: string, itemId: string, dataUrl: string | null): Promise<ActionResult<Order>> {
  const me = await guard("weigh");
  const repo = await getRepo();
  const order = await repo.getOrder(String(orderId));
  const item = order?.items.find((i) => i.id === String(itemId));
  if (!order || !item) return { ok: false, error: "Baris pesanan tidak ditemukan." };
  if (order.status === "cancelled") return { ok: false, error: "Pesanan ini sudah dibatalkan." };
  let file: { path: string; url: string | null } | null = null;
  if (dataUrl !== null) {
    const bytes = fromDataUrl(String(dataUrl), 900_000);
    const mime = bytes ? sniffMime(bytes) : null;
    if (!bytes || !mime || mime === "application/pdf") return { ok: false, error: "Foto tidak dapat dibaca. Coba foto lain." };
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    file = await putFile("lot-photos", `orders/${order.delivery_date}/${randomUUID()}.${ext}`, bytes, mime);
  }
  const r = await repo.setItemPhoto(order.id, item.id, file?.url ?? null, file?.path ?? null);
  if (!r.ok && file) await removeFile("lot-photos", file.path).catch(() => undefined);
  if (r.ok && item.photo_path) await removeFile("lot-photos", item.photo_path).catch(() => undefined);
  if (r.ok) await logActivity(me, "order.photo", order.code, { item: `${item.product_name} ${item.variant_label}`, photo: file ? "baru" : "dihapus" });
  revalidatePath(`/admin/pesanan/${order.id}`);
  return wrap(r);
}

export async function setItemLotAction(orderId: string, itemId: string, code: string | null) {
  const me = await guard("packing");
  const r = await (await getRepo()).setItemLot(String(orderId), String(itemId), code ? String(code) : null);
  if (r.ok) await logActivity(me, "order.lot", r.data.code, { item_id: itemId, lot: code || null });
  revalidatePath(`/admin/pesanan/${orderId}`);
  return wrap(r);
}

/** Core temperatures written on the route sheet ("2,5" or "2.5"; empty clears). */
export async function setOrderTempsAction(orderId: string, packed: string, dispatch: string) {
  const me = await guard("packing");
  const parse = (v: string) => { const t = String(v ?? "").trim().replace(",", "."); return t === "" ? null : Number(t); };
  const a = parse(packed), b = parse(dispatch);
  if ((a !== null && !Number.isFinite(a)) || (b !== null && !Number.isFinite(b))) return wrap<Order>({ ok: false, error: "Tulis suhu sebagai angka, misalnya 2,5." });
  const r = await (await getRepo()).setOrderTemps(String(orderId), a === null ? null : Math.round(a * 10) / 10, b === null ? null : Math.round(b * 10) / 10);
  if (r.ok) await logActivity(me, "order.temps", r.data.code, { packed: r.data.temp_packed, dispatch: r.data.temp_dispatch });
  return wrap(r);
}

/** A supplier document (PDF or photo, up to 2 MB) with its validity. */
export async function addSupplierDocumentAction(d: { supplier: string; kind: SupplierDocument["kind"]; number: string; valid_until: string | null; file_name: string; dataUrl: string }): Promise<ActionResult<SupplierDocument>> {
  const me = await guard("packing");
  const supplier = String(d.supplier ?? "").trim();
  if (supplier.length < 2 || supplier.length > 80) return { ok: false, error: "Nama pemasok harus 2–80 karakter dan sama dengan nama di Belanja subuh." };
  if (!["halal", "nkv", "other"].includes(d.kind)) return { ok: false, error: "Jenis dokumen tidak valid." };
  if (d.valid_until && !/^\d{4}-\d{2}-\d{2}$/.test(d.valid_until)) return { ok: false, error: "Tanggal berlaku tidak valid." };
  const bytes = fromDataUrl(d.dataUrl, 2_000_000);
  if (!bytes) return { ok: false, error: "Ukuran file maksimal 2 MB." };
  const mime = sniffMime(bytes);
  if (!mime) return { ok: false, error: "File harus PDF, JPG, PNG atau WebP." };
  const name = String(d.file_name ?? "").replace(/[^\w.\- ]/g, "_").slice(0, 80) || "dokumen";
  const file = await putFile("documents", `${supplier.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}/${rand()}-${name}`, bytes, mime);
  const r = await (await getRepo()).addSupplierDocument({ supplier, kind: d.kind, number: String(d.number ?? "").trim().slice(0, 80), valid_until: d.valid_until || null, file_path: file.path, file_name: name, mime });
  if (r.ok) await logActivity(me, "document.add", supplier, { kind: d.kind, number: r.data.number, valid_until: r.data.valid_until });
  if (!r.ok) await removeFile("documents", file.path).catch(() => undefined);
  revalidatePath("/admin/dokumen");
  return wrap(r);
}

export async function deleteSupplierDocumentAction(id: string): Promise<ActionResult<null>> {
  const me = await guard("packing");
  const r = await (await getRepo()).deleteSupplierDocument(String(id));
  if (!r.ok) return { ok: false, error: r.error };
  await logActivity(me, "document.delete", r.data.supplier, { kind: r.data.kind, number: r.data.number });
  await removeFile("documents", r.data.file_path).catch(() => undefined);
  revalidatePath("/admin/dokumen");
  return { ok: true, data: null };
}
