"use server";
// Market intelligence (owner only): collect now, link products to outside commodities, log auction prices.
import { revalidatePath } from "next/cache";
import { getRepo } from "@/lib/data";
import { getPrincipal, type Principal } from "@/lib/auth";
import { can } from "@/lib/roles";
import { logActivity } from "@/lib/activity";
import { addDays, nowJakarta } from "@/lib/format";
import { runIntel, type RunReport } from "@/lib/intel/run";
import { intelSeriesId } from "@/lib/intel/sources";
import type { IntelLink, IntelSupplier } from "@/lib/types";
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
