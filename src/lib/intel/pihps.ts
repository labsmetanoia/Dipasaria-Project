// Bank Indonesia PIHPS (https://www.bi.go.id/hargapangan): daily prices of broiler chicken meat and chicken eggs at
// four market levels, nationally and per province. The site's own grid feed is used as the site uses it (no key).
import type { IntelLevel, IntelObservation, IntelSeries } from "@/lib/types";
import { fetchJson, IntelFetchError, rupiahNumber } from "./http";
import { intelSeriesId, regionSlug } from "./sources";

const PAGE = "https://www.bi.go.id/hargapangan";
/** Bank Indonesia's site refuses automated requests ("Akses Ditolak", found 29 December 2026). That refusal is
 * respected: nothing is asked of it unless PIHPS_ENABLED=1, to be set only once Bank Indonesia has given permission. */
export const pihpsEnabled = () => process.env.PIHPS_ENABLED === "1";
const FEED = "https://www.bi.go.id/hargapangan/WebSite/TabelHarga/GetGridDataKomoditas";

export const PIHPS_COMMODITIES = [
  { key: "com_7", name: "Daging ayam ras segar" },
  { key: "com_10", name: "Telur ayam ras segar" },
] as const;

/** PIHPS price_type_id → level */
export const PIHPS_LEVELS: Array<{ id: number; level: IntelLevel }> = [
  { id: 4, level: "producer" },
  { id: 3, level: "wholesale" },
  { id: 2, level: "retail_modern" },
  { id: 1, level: "retail_traditional" },
];

/** "21/12/2026" → "2026-12-21" */
const isoOf = (k: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(k);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

export function parsePihps(json: unknown, commodity: { key: string; name: string }, level: IntelLevel, fetchedAt: string): { series: IntelSeries[]; obs: IntelObservation[] } {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) throw new IntelFetchError("format PIHPS berubah: daftar data tidak ditemukan");
  const out = { series: [] as IntelSeries[], obs: [] as IntelObservation[] };
  for (const r of rows as Record<string, unknown>[]) {
    const name = typeof r.name === "string" ? r.name.trim() : "";
    if (!name) continue;
    const national = name === "Semua Provinsi" || r.level === 0;
    const regionKind = national ? "national" : "province";
    const sid = intelSeriesId("pihps", commodity.key, level, regionKind, national ? "id" : name, "daily");
    let any = false;
    for (const [k, v] of Object.entries(r)) {
      const asOf = isoOf(k);
      const value = asOf ? rupiahNumber(v) : null;
      if (!asOf || value === null) continue;
      out.obs.push({ series_id: sid, as_of: asOf, value, fetched_at: fetchedAt });
      any = true;
    }
    if (any) out.series.push({ id: sid, source_id: "pihps", commodity_key: commodity.key, name: commodity.name, latin_name: null, level, region_kind: regionKind, region_code: national ? "id" : regionSlug(name), region_name: national ? "Indonesia" : name, unit: "Rp/kg", cadence: "daily", data_class: "official", source_url: PAGE });
  }
  return out;
}

export function fetchPihps(commodityKey: string, priceTypeId: number, from: string, to: string) {
  const q = new URLSearchParams({ price_type_id: String(priceTypeId), comcat_id: commodityKey, province_id: "", regency_id: "", market_id: "", tipe_laporan: "1", start_date: from, end_date: to });
  return fetchJson(`${FEED}?${q}`, {
    fixture: `pihps-${commodityKey}-${priceTypeId}`,
    fallback: "pihps-com7-producer",
    timeoutMs: 8000,
    init: { headers: { "X-Requested-With": "XMLHttpRequest", Referer: "https://www.bi.go.id/hargapangan/TabelHarga/PasarTradisionalKomoditas" } },
  });
}

const MONTH: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Mei: "05", Jun: "06", Jul: "07", Aug: "08", Agu: "08", Sep: "09", Oct: "10", Okt: "10", Nov: "11", Dec: "12", Des: "12" };
const COMMODITY_BY_NAME: Record<string, (typeof PIHPS_COMMODITIES)[number]> = { "daging ayam ras segar": PIHPS_COMMODITIES[0], "telur ayam ras segar": PIHPS_COMMODITIES[1] };

/** National monthly averages ("Jan 2025": "28,450") for the seasonal view: one series per commodity and level. */
export function parsePihpsMonthly(json: unknown, level: IntelLevel, today: string, fetchedAt: string): { series: IntelSeries[]; obs: IntelObservation[] } {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) throw new IntelFetchError("format PIHPS berubah: daftar data tidak ditemukan");
  const out = { series: [] as IntelSeries[], obs: [] as IntelObservation[] };
  for (const r of rows as Record<string, unknown>[]) {
    const c = typeof r.name === "string" ? COMMODITY_BY_NAME[r.name.trim().toLowerCase()] : undefined;
    if (!c) continue;
    const sid = intelSeriesId("pihps", c.key, level, "national", "id", "monthly");
    let any = false;
    for (const [k, v] of Object.entries(r)) {
      const m = /^([A-Za-z]{3}) (\d{4})$/.exec(k);
      const value = m && MONTH[m[1]] ? rupiahNumber(v) : null;
      if (!m || value === null) continue;
      const asOf = `${m[2]}-${MONTH[m[1]]}-01`;
      if (asOf > today) continue;
      out.obs.push({ series_id: sid, as_of: asOf, value, fetched_at: fetchedAt });
      any = true;
    }
    if (any) out.series.push({ id: sid, source_id: "pihps", commodity_key: c.key, name: c.name, latin_name: null, level, region_kind: "national", region_code: "id", region_name: "Indonesia", unit: "Rp/kg", cadence: "monthly", data_class: "official", source_url: PAGE });
  }
  if (out.obs.length === 0) throw new IntelFetchError("format PIHPS berubah: rata-rata bulanan tidak ditemukan");
  return out;
}

export function fetchPihpsMonthly(priceTypeId: number, from: string, to: string) {
  const q = new URLSearchParams({ price_type_id: String(priceTypeId), comcat_id: PIHPS_COMMODITIES.map((c) => c.key).join(","), province_id: "", regency_id: "", market_id: "", tipe_laporan: "3", start_date: from, end_date: to });
  return fetchJson(`https://www.bi.go.id/hargapangan/WebSite/TabelHarga/GetGridDataDaerah?${q}`, {
    fixture: `pihps-monthly-${priceTypeId}`,
    fallback: "pihps-monthly",
    timeoutMs: 8000,
    init: { headers: { "X-Requested-With": "XMLHttpRequest", Referer: "https://www.bi.go.id/hargapangan/TabelHarga/PasarTradisionalDaerah" } },
  });
}

/** The ten strategic foods PIHPS follows, by category (traditional markets, national monthly average). */
export const PIHPS_FOODS = [
  { key: "cat_1", name: "Beras" }, { key: "cat_2", name: "Daging ayam" }, { key: "cat_3", name: "Daging sapi" }, { key: "cat_4", name: "Telur ayam" }, { key: "cat_5", name: "Bawang merah" },
  { key: "cat_6", name: "Bawang putih" }, { key: "cat_7", name: "Cabai merah" }, { key: "cat_8", name: "Cabai rawit" }, { key: "cat_9", name: "Minyak goreng" }, { key: "cat_10", name: "Gula pasir" },
] as const;

/** Category rows (level 1) of the monthly grid: one national series per food. */
export function parsePihpsFood(json: unknown, today: string, fetchedAt: string): { series: IntelSeries[]; obs: IntelObservation[] } {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) throw new IntelFetchError("format PIHPS berubah: daftar data tidak ditemukan");
  const byName = new Map(PIHPS_FOODS.map((f) => [f.name.toLowerCase(), f]));
  const out = { series: [] as IntelSeries[], obs: [] as IntelObservation[] };
  for (const r of rows as Record<string, unknown>[]) {
    const f = r.level === 1 && typeof r.name === "string" ? byName.get(r.name.trim().toLowerCase()) : undefined;
    if (!f) continue;
    const sid = intelSeriesId("pihps", f.key, "retail_traditional", "national", "id", "monthly");
    let any = false;
    for (const [k, v] of Object.entries(r)) {
      const m = /^([A-Za-z]{3}) (\d{4})$/.exec(k);
      const value = m && MONTH[m[1]] ? rupiahNumber(v) : null;
      if (!m || value === null) continue;
      const asOf = `${m[2]}-${MONTH[m[1]]}-01`;
      if (asOf > today) continue;
      out.obs.push({ series_id: sid, as_of: asOf, value, fetched_at: fetchedAt });
      any = true;
    }
    if (any) out.series.push({ id: sid, source_id: "pihps", commodity_key: f.key, name: f.name, latin_name: null, level: "retail_traditional", region_kind: "national", region_code: "id", region_name: "Indonesia", unit: "Rp/kg", cadence: "monthly", data_class: "official", source_url: PAGE });
  }
  if (out.series.length < 5) throw new IntelFetchError("format PIHPS berubah: kelompok pangan tidak ditemukan");
  return out;
}

export function fetchPihpsFood(from: string, to: string) {
  const q = new URLSearchParams({ price_type_id: "1", comcat_id: PIHPS_FOODS.map((f) => f.key).join(","), province_id: "", regency_id: "", market_id: "", tipe_laporan: "3", start_date: from, end_date: to });
  return fetchJson(`https://www.bi.go.id/hargapangan/WebSite/TabelHarga/GetGridDataDaerah?${q}`, {
    fixture: "pihps-food",
    timeoutMs: 8000,
    init: { headers: { "X-Requested-With": "XMLHttpRequest", Referer: "https://www.bi.go.id/hargapangan/TabelHarga/PasarTradisionalDaerah" } },
  });
}
