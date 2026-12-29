"use server";
// Market intelligence (owner only): collect now, link products to outside commodities, log auction prices.
import { revalidatePath } from "next/cache";
import { getRepo } from "@/lib/data";
import { getPrincipal, type Principal } from "@/lib/auth";
import { can } from "@/lib/roles";
import { logActivity } from "@/lib/activity";
import { addDays, nowJakarta } from "@/lib/format";
import { runIntel, type RunReport } from "@/lib/intel/run";
import { EXTREME_WINDOWS, MOVE_WINDOWS, runAlerts } from "@/lib/intel/alerts";
import { afterCollection, chatSender } from "@/lib/intel/after";
import { intelSeriesId } from "@/lib/intel/sources";
import type { IntelAlertKind, IntelAlertRule, IntelLevel, IntelLink, IntelReference, IntelSupplier } from "@/lib/types";
import { cleanSupplier, type SupplierInput } from "@/lib/intel/suppliers";

type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

async function owner(): Promise<Principal> {
  const p = await getPrincipal();
  if (!p || !can(p.role, null)) throw new Error("Tidak berwenang.");
  return p;
}

const refresh = () => revalidatePath("/admin/intel", "layout");

/** Runs as many collection tasks as fit in about 8 seconds; press again to continue. */
export async function runIntelNowAction(): Promise<ActionResult<RunReport>> {
  const me = await owner();
  const repo = await getRepo();
  const report = await runIntel(repo, { budgetMs: 8000 });
  if (report.remaining === 0) await afterCollection(repo);
  await logActivity(me, "intel.run", `${report.done.length} tugas`, { remaining: report.remaining });
  refresh();
  return { ok: true, data: report };
}

const SOURCES = new Set(["pipp", "pihps", "sp2kp"]);

export async function saveIntelLinksAction(productId: string, links: Array<Pick<IntelLink, "source_id" | "commodity_key" | "label">>): Promise<ActionResult<IntelLink[]>> {
  const me = await owner();
  if (links.length > 6) return { ok: false, error: "Paling banyak 6 sumber per produk." };
  const clean: IntelLink[] = [];
  for (const l of links) {
    const key = String(l.commodity_key ?? "").trim();
    if (!SOURCES.has(l.source_id) || !/^[A-Za-z0-9_]{1,40}$/.test(key)) return { ok: false, error: "Sumber atau kode komoditas tidak dikenal." };
    if (!clean.some((c) => c.source_id === l.source_id && c.commodity_key === key)) clean.push({ product_id: productId, source_id: l.source_id, commodity_key: key, label: String(l.label ?? "").slice(0, 120) });
  }
  const repo = await getRepo();
  const r = await repo.setIntelLinks(productId, clean);
  if (!r.ok) return r;
  await logActivity(me, "intel.links", productId, { links: clean.map((c) => `${c.source_id}:${c.commodity_key}`) });
  refresh();
  return { ok: true, data: r.data };
}

/** The buyer's note of today's (or a recent) auction price at Muara Baru: a market observation, not an official figure. */
export async function addAuctionPriceAction(input: { productId: string; date: string; pricePerKg: number }): Promise<ActionResult<null>> {
  const me = await owner();
  const today = nowJakarta().date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date > today || input.date < addDays(today, -60)) return { ok: false, error: "Tanggal harus dalam 60 hari terakhir dan tidak boleh di masa depan." };
  const price = Math.round(Number(input.pricePerKg));
  if (!Number.isFinite(price) || price < 1000 || price > 5_000_000) return { ok: false, error: "Isi harga per kg dalam rupiah, misalnya 85000." };
  const repo = await getRepo();
  const product = (await repo.getProducts({ includeInactive: true })).find((p) => p.id === input.productId);
  if (!product) return { ok: false, error: "Produk tidak ditemukan." };
  const id = intelSeriesId("manual", product.id, "auction", "port", "muara-baru", "daily");
  await repo.upsertIntelSeries([{ id, source_id: "manual", commodity_key: product.id, name: product.name, latin_name: product.scientific_name, level: "auction", region_kind: "port", region_code: "muara-baru", region_name: "Muara Baru (PPS Nizam Zachman)", unit: "Rp/kg", cadence: "daily", data_class: "observation", source_url: "" }]);
  await repo.upsertIntelObservations([{ series_id: id, as_of: input.date, value: price, fetched_at: new Date().toISOString() }]);
  await logActivity(me, "intel.auction", product.name, { date: input.date, price });
  refresh();
  return { ok: true, data: null };
}

export async function deleteAuctionPriceAction(seriesId: string, asOf: string): Promise<ActionResult<null>> {
  const me = await owner();
  if (!seriesId.startsWith("s:manual:")) return { ok: false, error: "Hanya catatan lelang yang bisa dihapus di sini." };
  const r = await (await getRepo()).deleteIntelObservation(seriesId, asOf);
  if (!r.ok) return r;
  await logActivity(me, "intel.auction_delete", seriesId, { date: asOf });
  refresh();
  return { ok: true, data: null };
}

export async function saveSupplierAction(input: SupplierInput): Promise<ActionResult<IntelSupplier>> {
  const me = await owner();
  const c = cleanSupplier(input);
  if (!c.ok) return c;
  const r = await (await getRepo()).saveIntelSupplier(c.data);
  if (!r.ok) return r;
  await logActivity(me, input.id ? "intel.supplier_update" : "intel.supplier_add", r.data.name, { kind: r.data.kind, status: r.data.status });
  refresh();
  return { ok: true, data: r.data };
}

export async function deleteSupplierAction(id: string): Promise<ActionResult<null>> {
  const me = await owner();
  const repo = await getRepo();
  const cur = (await repo.listIntelSuppliers()).find((s) => s.id === id);
  const r = await repo.deleteIntelSupplier(id);
  if (!r.ok) return r;
  await logActivity(me, "intel.supplier_delete", cur?.name ?? id);
  refresh();
  return { ok: true, data: null };
}

const REF_TARGETS: Record<string, { source_id: string; commodity_key: string; level: IntelLevel }> = {
  "pihps:com_7:producer": { source_id: "pihps", commodity_key: "com_7", level: "producer" },
  "pihps:com_7:retail_traditional": { source_id: "pihps", commodity_key: "com_7", level: "retail_traditional" },
  "pihps:com_10:producer": { source_id: "pihps", commodity_key: "com_10", level: "producer" },
  "pihps:com_10:retail_traditional": { source_id: "pihps", commodity_key: "com_10", level: "retail_traditional" },
  "sp2kp:30:consumer": { source_id: "sp2kp", commodity_key: "30", level: "consumer" },
  "sp2kp:27:consumer": { source_id: "sp2kp", commodity_key: "27", level: "consumer" },
  "sp2kp:25:consumer": { source_id: "sp2kp", commodity_key: "25", level: "consumer" },
  "sp2kp:40:consumer": { source_id: "sp2kp", commodity_key: "40", level: "consumer" },
};

/** Adds or changes a reference price (a price set by regulation) and the market series it is compared with. */
export async function saveReferenceAction(input: { id?: string; name: string; kind: string; value: number | string; target: string; regulation?: string; source_url?: string; valid_from?: string; note?: string }): Promise<ActionResult<IntelReference>> {
  const me = await owner();
  const name = String(input.name ?? "").trim().slice(0, 120);
  if (name.length < 2) return { ok: false, error: "Isi nama harga acuan." };
  if (input.kind !== "floor" && input.kind !== "ceiling") return { ok: false, error: "Pilih jenis: batas bawah atau batas atas." };
  const value = Math.round(Number(String(input.value).replace(/\D/g, "")));
  if (!Number.isFinite(value) || value < 100 || value > 5_000_000) return { ok: false, error: "Isi harga acuan dalam rupiah per kg, misalnya 26500." };
  const target = REF_TARGETS[input.target];
  if (!target) return { ok: false, error: "Pilih harga pasar pembandingnya." };
  const url = String(input.source_url ?? "").trim().slice(0, 300);
  if (url && !/^https:\/\/[^\s]+$/.test(url)) return { ok: false, error: "Tautan peraturan harus diawali https://." };
  const validFrom = input.valid_from && /^\d{4}-\d{2}-\d{2}$/.test(input.valid_from) ? input.valid_from : null;
  const r = await (await getRepo()).saveIntelReference({ ...(input.id ? { id: input.id } : {}), name, kind: input.kind, value, unit: "Rp/kg", ...target, regulation: String(input.regulation ?? "").trim().slice(0, 160), source_url: url, valid_from: validFrom, note: String(input.note ?? "").trim().slice(0, 300) });
  if (!r.ok) return r;
  await logActivity(me, "intel.reference", r.data.name, { value });
  refresh();
  return { ok: true, data: r.data };
}

export async function deleteReferenceAction(id: string): Promise<ActionResult<null>> {
  const me = await owner();
  const r = await (await getRepo()).deleteIntelReference(id);
  if (!r.ok) return r;
  await logActivity(me, "intel.reference_delete", id);
  refresh();
  return { ok: true, data: null };
}

const ALERT_KINDS = new Set<IntelAlertKind>(["above", "below", "move", "extreme", "unusual"]);

/** Adds a price alert on one series. Threshold: rupiah for above/below, percent for move. */
export async function saveAlertRuleAction(input: { series_id: string; kind: string; threshold?: number | string; window_days?: number | string }): Promise<ActionResult<IntelAlertRule>> {
  const me = await owner();
  const kind = input.kind as IntelAlertKind;
  if (!ALERT_KINDS.has(kind)) return { ok: false, error: "Pilih jenis peringatan." };
  const repo = await getRepo();
  const series = (await repo.listIntelSeries({ ids: [String(input.series_id)] }))[0];
  if (!series || series.cadence !== "daily") return { ok: false, error: "Pilih harga harian yang ingin diawasi." };
  let threshold: number | null = null, window = 7;
  if (kind === "above" || kind === "below") {
    threshold = Math.round(Number(String(input.threshold ?? "").replace(/\D/g, "")));
    if (!Number.isFinite(threshold) || threshold < 100 || threshold > 5_000_000) return { ok: false, error: "Isi batas harga dalam rupiah per kg, misalnya 45000." };
  } else if (kind === "move") {
    threshold = Number(String(input.threshold ?? "").replace(",", "."));
    if (!Number.isFinite(threshold) || threshold < 1 || threshold > 100) return { ok: false, error: "Isi persen perubahan antara 1 dan 100, misalnya 5." };
    window = Number(input.window_days);
    if (!MOVE_WINDOWS.includes(window)) return { ok: false, error: "Pilih jangka waktu perubahan." };
  } else if (kind === "extreme") {
    window = Number(input.window_days);
    if (!EXTREME_WINDOWS.includes(window)) return { ok: false, error: "Pilih jangka waktu pembanding." };
  }
  if ((await repo.listIntelAlertRules()).length >= 40) return { ok: false, error: "Sudah ada 40 peringatan. Hapus yang tidak dipakai dulu." };
  const r = await repo.saveIntelAlertRule({ series_id: series.id, kind, threshold, window_days: window });
  if (!r.ok) return r;
  await logActivity(me, "intel.alert", series.name, { kind });
  refresh();
  return { ok: true, data: r.data };
}

export async function toggleAlertRuleAction(id: string, active: boolean): Promise<ActionResult<null>> {
  await owner();
  // switching a rule back on arms it, so it can fire on the next check
  const r = await (await getRepo()).updateIntelAlertRule(id, active ? { active: true, armed: true } : { active: false });
  if (r.ok) refresh();
  return r.ok ? { ok: true, data: null } : r;
}

export async function deleteAlertRuleAction(id: string): Promise<ActionResult<null>> {
  const me = await owner();
  const r = await (await getRepo()).deleteIntelAlertRule(id);
  if (!r.ok) return r;
  await logActivity(me, "intel.alert_delete", id);
  refresh();
  return { ok: true, data: null };
}

/** Checks every alert now, without waiting for the evening collection. */
export async function checkAlertsNowAction(): Promise<ActionResult<{ checked: number; fired: number }>> {
  await owner();
  const run = await runAlerts(await getRepo(), undefined, chatSender());
  if (!run) return { ok: false, error: "Tabel peringatan belum ada. Jalankan pembaruan database dulu." };
  refresh();
  return { ok: true, data: { checked: run.checked, fired: run.fired.length } };
}
