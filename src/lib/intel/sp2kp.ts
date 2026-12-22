// Kemendag SP2KP: national daily consumer price (weighted), per commodity variant. Only variant codes confirmed by
// name are listed: kembung (30) was confirmed against KKP's dashboard, which republishes SP2KP. Other fish codes wait
// until their names are verified (see docs/market-intelligence.md), so no price is ever shown under a guessed name.
import type { IntelObservation, IntelSeries } from "@/lib/types";
import { fetchJson, IntelFetchError } from "./http";
import { intelSeriesId } from "./sources";

const PAGE = "https://sisp.kemendag.go.id/";
const FEED = "https://api-sp2kp.kemendag.go.id/report/api/hnt/history-series";

export const SP2KP_VARIANTS = [{ key: "30", name: "Ikan kembung", latin: "Rastrelliger spp." }] as const;

export function parseSp2kp(json: unknown, variant: { key: string; name: string; latin: string | null }, fetchedAt: string): { series: IntelSeries[]; obs: IntelObservation[] } {
  const d = json as { status?: unknown; data?: unknown } | null;
  if (d?.status !== "success" || !Array.isArray(d.data)) throw new IntelFetchError("format SP2KP berubah: data tidak ditemukan");
  const sid = intelSeriesId("sp2kp", variant.key, "consumer", "national", "id", "daily");
  const obs: IntelObservation[] = [];
  for (const r of d.data as Record<string, unknown>[]) {
    const asOf = typeof r.tanggal_data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.tanggal_data) ? r.tanggal_data : null;
    const value = typeof r.harga === "number" && r.harga > 0 ? Math.round(r.harga) : null;
    if (asOf && value !== null) obs.push({ series_id: sid, as_of: asOf, value, fetched_at: fetchedAt });
  }
  const series: IntelSeries[] = obs.length ? [{ id: sid, source_id: "sp2kp", commodity_key: variant.key, name: variant.name, latin_name: variant.latin, level: "consumer", region_kind: "national", region_code: "id", region_name: "Indonesia", unit: "Rp/kg", cadence: "daily", data_class: "official", source_url: PAGE }] : [];
  return { series, obs };
}

export function fetchSp2kp(variantKey: string, from: string, to: string) {
  return fetchJson(`${FEED}?tanggal_start=${from}&tanggal_end=${to}&variant_id=${encodeURIComponent(variantKey)}`, { fixture: `sp2kp-${variantKey}` });
}
