// KKP PIPP (Pusat Informasi Pelabuhan Perikanan, https://pipp.kkp.go.id/): average price of fish landed at the
// fishing ports (fisher level), nationally and per port; monthly landing volume and value; ports with coordinates.
// The site's own data feeds are used as the site uses them (no key). They are undocumented, so every parser checks the
// shape and throws IntelFetchError instead of saving numbers it does not understand.
import type { IntelCadence, IntelObservation, IntelPlace, IntelSeries } from "@/lib/types";
import { fetchJson, IntelFetchError, rupiahNumber } from "./http";
import { intelSeriesId, regionSlug } from "./sources";

const BASE = "https://pipp.kkp.go.id/beranda";
const PAGE = "https://pipp.kkp.go.id/";

export type PippPeriod = "Harian" | "Mingguan" | "Bulanan";
const CADENCE: Record<PippPeriod, IntelCadence> = { Harian: "daily", Mingguan: "weekly", Bulanan: "monthly" };

/** The date a PIPP figure is filed under: the day, the Monday of the week, or the first of the month (Jakarta dates). */
export function pippAsOf(period: PippPeriod, today: string): string {
  if (period === "Harian") return today;
  if (period === "Bulanan") return `${today.slice(0, 8)}01`;
  const d = new Date(`${today}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

interface Parsed { series: IntelSeries[]; obs: IntelObservation[] }

function rowsOf(json: unknown, key = "data"): Record<string, unknown>[] {
  const rows = (json as Record<string, unknown> | null)?.[key];
  if (!Array.isArray(rows)) throw new IntelFetchError("format PIPP berubah: daftar data tidak ditemukan");
  return rows as Record<string, unknown>[];
}

/** National average landing price per species. */
export function parseNational(json: unknown, period: PippPeriod, today: string, fetchedAt: string): Parsed {
  const asOf = pippAsOf(period, today);
  const cadence = CADENCE[period];
  const out: Parsed = { series: [], obs: [] };
  for (const r of rowsOf(json)) {
    const id = r.id_jenis_ikan;
    const name = typeof r.nama_jenis_ikan === "string" ? r.nama_jenis_ikan.trim() : "";
    const value = rupiahNumber(r.harga_rata_rata);
    if ((typeof id !== "number" && typeof id !== "string") || !name || value === null) continue;
    const sid = intelSeriesId("pipp", String(id), "landing", "national", "id", cadence);
    out.series.push({ id: sid, source_id: "pipp", commodity_key: String(id), name, latin_name: typeof r.nama_latin === "string" ? r.nama_latin.trim() || null : null, level: "landing", region_kind: "national", region_code: "id", region_name: "Indonesia", unit: "Rp/kg", cadence, data_class: "official", source_url: PAGE });
    out.obs.push({ series_id: sid, as_of: asOf, value, fetched_at: fetchedAt });
  }
  return out;
}

/** Landing price of one species at each port that reported it. */
export function parsePorts(json: unknown, species: { key: string; name: string; latin: string | null }, period: PippPeriod, today: string, fetchedAt: string): Parsed {
  const asOf = pippAsOf(period, today);
  const cadence = CADENCE[period];
  const out: Parsed = { series: [], obs: [] };
  for (const r of rowsOf(json)) {
    const port = typeof r.nama_pelabuhan === "string" ? r.nama_pelabuhan.trim() : "";
    const prov = typeof r.provinsi === "string" ? r.provinsi.trim() : "";
    const value = rupiahNumber(r.harga_rata_rata);
    if (!port || value === null) continue;
    const sid = intelSeriesId("pipp", species.key, "landing", "port", port, cadence);
    out.series.push({ id: sid, source_id: "pipp", commodity_key: species.key, name: species.name, latin_name: species.latin, level: "landing", region_kind: "port", region_code: regionSlug(port), region_name: prov ? `${port}, ${prov}` : port, unit: "Rp/kg", cadence, data_class: "official", source_url: PAGE });
    out.obs.push({ series_id: sid, as_of: asOf, value, fetched_at: fetchedAt });
  }
  return out;
}

/** Ports with landings in the period, with coordinates and port class, for the map. */
export function parsePortPlaces(json: unknown, now: string): IntelPlace[] {
  const out: IntelPlace[] = [];
  for (const p of rowsOf(json, "pelabuhan_pendaratan_ikan")) {
    const lat = Number(p.lintang), lng = Number(p.bujur);
    const name = typeof p.nama_pelabuhan === "string" ? p.nama_pelabuhan.trim() : "";
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -15 || lat > 10 || lng < 90 || lng > 145) continue;
    const ext = String(p.id_pelabuhan ?? name);
    out.push({ id: `pipp:${ext}`, source_id: "pipp", external_id: ext, name, kind: "port", port_class: typeof p.jenis_pelabuhan === "string" ? p.jenis_pelabuhan : null, province: String(p.provinsi ?? ""), regency: String(p.kabupaten_kota ?? ""), lat, lng, area_code: typeof p.kode_pelabuhan === "string" ? p.kode_pelabuhan : null, updated_at: now });
  }
  return out;
}

/** National monthly landing volume (kg) and value (Rp) for the years the chart shows. Future months are skipped. */
export function parseVolume(json: unknown, today: string, fetchedAt: string): Parsed {
  const o = (json as { volume_dan_nilai_perdaratan_ikan?: { column_chart_option?: Record<string, unknown> } } | null)?.volume_dan_nilai_perdaratan_ikan?.column_chart_option;
  if (!o) throw new IntelFetchError("format PIPP berubah: grafik volume tidak ditemukan");
  const out: Parsed = { series: [], obs: [] };
  const kinds = [{ cols: [1, 2], level: "landing_volume" as const, unit: "kg", name: "Volume pendaratan ikan" }, { cols: [3, 4], level: "landing_value" as const, unit: "Rp", name: "Nilai pendaratan ikan" }];
  for (const k of kinds) {
    const sid = intelSeriesId("pipp", k.level, k.level, "national", "id", "monthly");
    let any = false;
    for (const c of k.cols) {
      const year = Number(o[`column_${c}_series_name`]);
      let data: unknown;
      try { data = JSON.parse(String(o[`column_${c}_series_data`])); } catch { throw new IntelFetchError("format PIPP berubah: data volume tidak terbaca"); }
      if (!Number.isInteger(year) || !Array.isArray(data) || data.length > 12) throw new IntelFetchError("format PIPP berubah: data volume tidak terbaca");
      data.forEach((v, m) => {
        const asOf = `${year}-${String(m + 1).padStart(2, "0")}-01`;
        const n = Number(v);
        if (asOf > today || !Number.isFinite(n) || n <= 0) return;
        out.obs.push({ series_id: sid, as_of: asOf, value: Math.round(n), fetched_at: fetchedAt });
        any = true;
      });
    }
    if (any) out.series.push({ id: sid, source_id: "pipp", commodity_key: k.level, name: k.name, latin_name: null, level: k.level, region_kind: "national", region_code: "id", region_name: "Indonesia", unit: k.unit, cadence: "monthly", data_class: "official", source_url: PAGE });
  }
  if (out.obs.length === 0) throw new IntelFetchError("PIPP tidak mengirim angka volume");
  return out;
}

/** National monthly vessel arrivals at the fishing ports, for the years the chart shows. Future months are skipped. */
export function parseArrivals(json: unknown, today: string, fetchedAt: string): Parsed {
  const o = (json as { aktivitas_kedatangan_kapal?: { column_chart_option?: Record<string, unknown> } } | null)?.aktivitas_kedatangan_kapal?.column_chart_option;
  if (!o) throw new IntelFetchError("format PIPP berubah: grafik kedatangan kapal tidak ditemukan");
  const sid = intelSeriesId("pipp", "vessel_arrivals", "vessel_arrivals", "national", "id", "monthly");
  const obs: IntelObservation[] = [];
  for (const c of [1, 2]) {
    const year = Number(o[`column_${c}_series_name`]);
    let data: unknown;
    try { data = JSON.parse(String(o[`column_${c}_series_data`])); } catch { throw new IntelFetchError("format PIPP berubah: data kedatangan kapal tidak terbaca"); }
    if (!Number.isInteger(year) || !Array.isArray(data) || data.length > 12) throw new IntelFetchError("format PIPP berubah: data kedatangan kapal tidak terbaca");
    data.forEach((v, m) => {
      const asOf = `${year}-${String(m + 1).padStart(2, "0")}-01`;
      const n = Number(v);
      if (asOf > today || !Number.isFinite(n) || n <= 0) return;
      obs.push({ series_id: sid, as_of: asOf, value: Math.round(n), fetched_at: fetchedAt });
    });
  }
  if (obs.length === 0) throw new IntelFetchError("PIPP tidak mengirim angka kedatangan kapal");
  return { series: [{ id: sid, source_id: "pipp", commodity_key: "vessel_arrivals", name: "Kedatangan kapal di pelabuhan perikanan", latin_name: null, level: "vessel_arrivals", region_kind: "national", region_code: "id", region_name: "Indonesia", unit: "kapal", cadence: "monthly", data_class: "official", source_url: PAGE }], obs };
}

export const pipp = {
  national: (period: PippPeriod) => fetchJson(`${BASE}/dt-harga-rata-rata-ikan-yang-didaratkan?showDataBy=${period}&jenisIkanSelected=&length=1000`, { fixture: `pipp-national-${period}`, fallback: "pipp-national-daily" }),
  byPort: (speciesKey: string, period: PippPeriod) => fetchJson(`${BASE}/dt-harga-rata-rata-ikan-yang-didaratkan-dipelabuhan?showDataBy=${period}&idJenisIkan=${encodeURIComponent(speciesKey)}&length=1000`, { fixture: `pipp-port-${speciesKey}`, fallback: "pipp-port-monthly-10373" }),
  ports: () => fetchJson(`${BASE}/peta-sebaran-pendaratan-ikan?showDataBy=Bulanan`, { fixture: "pipp-ports" }),
  arrivals: () => fetchJson(`${BASE}/aktivitas-kedatangan-kapal`, { fixture: "pipp-arrivals", timeoutMs: 8000 }),
  volume: () => fetchJson(`${BASE}/volume-dan-nilai-perdaratan-ikan?showDataBy=Bulanan`, { fixture: "pipp-volume" }),
};
