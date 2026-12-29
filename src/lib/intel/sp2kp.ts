// Kemendag SP2KP: national daily consumer price (weighted), per commodity variant. Every code below was read by name
// from Kemendag's own list (api-sp2kp.kemendag.go.id/master/api/variant/<code>, 29 December 2026), so no price is shown
// under a guessed name. Tongkol (20), teri (23) and bandeng (24) are on that list too but had no recent national price.
import type { IntelObservation, IntelSeries } from "@/lib/types";
import { fetchJson, IntelFetchError } from "./http";
import { intelSeriesId } from "./sources";

const PAGE = "https://sisp.kemendag.go.id/";
const FEED = "https://api-sp2kp.kemendag.go.id/report/api/hnt/history-series";

export interface Sp2kpVariant { key: string; name: string; latin: string | null; unit?: string }
/** What Dipasaria sells: chicken and eggs come from here since Bank Indonesia's site refuses automated requests. */
export const SP2KP_VARIANTS: Sp2kpVariant[] = [
  { key: "30", name: "Ikan kembung", latin: "Rastrelliger spp." },
  { key: "27", name: "Daging ayam ras", latin: null },
  { key: "25", name: "Telur ayam ras", latin: null },
  { key: "40", name: "Udang basah", latin: null },
];
/** Ten foods for the food-price view on Ekonomi (chicken and eggs are in both lists). */
export const SP2KP_FOODS: Sp2kpVariant[] = [
  { key: "52", name: "Beras medium", latin: null }, { key: "27", name: "Daging ayam ras", latin: null },
  { key: "19", name: "Daging sapi paha belakang", latin: null }, { key: "25", name: "Telur ayam ras", latin: null },
  { key: "13", name: "Bawang merah", latin: null }, { key: "38", name: "Bawang putih honan", latin: null },
  { key: "2", name: "Cabai merah keriting", latin: null }, { key: "10", name: "Cabai rawit merah", latin: null },
  { key: "17", name: "Minyak goreng kemasan premium", latin: null, unit: "Rp/liter" }, { key: "14", name: "Gula pasir curah", latin: null },
];
/** Every variant collected, each once. */
export const SP2KP_ALL: Sp2kpVariant[] = [...new Map([...SP2KP_VARIANTS, ...SP2KP_FOODS].map((v) => [v.key, v])).values()];

export function parseSp2kp(json: unknown, variant: Sp2kpVariant, fetchedAt: string): { series: IntelSeries[]; obs: IntelObservation[] } {
  const d = json as { status?: unknown; data?: unknown } | null;
  if (d?.status !== "success" || !Array.isArray(d.data)) throw new IntelFetchError("format SP2KP berubah: data tidak ditemukan");
  const sid = intelSeriesId("sp2kp", variant.key, "consumer", "national", "id", "daily");
  const obs: IntelObservation[] = [];
  for (const r of d.data as Record<string, unknown>[]) {
    const asOf = typeof r.tanggal_data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.tanggal_data) ? r.tanggal_data : null;
    const value = typeof r.harga === "number" && r.harga > 0 ? Math.round(r.harga) : null;
    if (asOf && value !== null) obs.push({ series_id: sid, as_of: asOf, value, fetched_at: fetchedAt });
  }
  const series: IntelSeries[] = obs.length ? [{ id: sid, source_id: "sp2kp", commodity_key: variant.key, name: variant.name, latin_name: variant.latin, level: "consumer", region_kind: "national", region_code: "id", region_name: "Indonesia", unit: variant.unit ?? "Rp/kg", cadence: "daily", data_class: "official", source_url: PAGE }] : [];
  return { series, obs };
}

export function fetchSp2kp(variantKey: string, from: string, to: string) {
  return fetchJson(`${FEED}?tanggal_start=${from}&tanggal_end=${to}&variant_id=${encodeURIComponent(variantKey)}`, { fixture: `sp2kp-${variantKey}` });
}
