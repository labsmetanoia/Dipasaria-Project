// NOAA OISST v2.1 (near-real-time), served by NOAA CoastWatch ERDDAP: daily sea-surface temperature and its anomaly
// (difference from the long-term average for the date) on a 0.25° grid. Public domain, no key. One request fetches every
// eighth cell (2°) over Indonesian waters, about 240 points; land cells come back empty and are dropped.
import type { IntelLayer, SstPoint } from "@/lib/types";
import { fetchJson, IntelFetchError } from "./http";

const DATASET = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg_LonPM180";
const BOX = "[(last)][(0.0)][(-11.125):8:(6.875)][(95.125):8:(141.125)]";
/** Side of one drawn cell in degrees (8 cells of 0.25°). */
export const SST_CELL_DEG = 2;

export function parseSst(json: unknown, fetchedAt: string): IntelLayer<{ points: SstPoint[] }> {
  const t = (json as { table?: { columnNames?: unknown; rows?: unknown } } | null)?.table;
  const names = t?.columnNames, rows = t?.rows;
  if (!Array.isArray(names) || !Array.isArray(rows)) throw new IntelFetchError("format ERDDAP berubah: tabel tidak ditemukan");
  const col = (n: string) => names.indexOf(n);
  const [iT, iLat, iLng, iSst, iAnom] = [col("time"), col("latitude"), col("longitude"), col("sst"), col("anom")];
  if (iT < 0 || iLat < 0 || iLng < 0 || iSst < 0) throw new IntelFetchError("format ERDDAP berubah: kolom suhu tidak ditemukan");
  const points: SstPoint[] = [];
  let asOf = "";
  for (const r of rows as unknown[][]) {
    const sst = r[iSst], lat = r[iLat], lng = r[iLng];
    if (typeof sst !== "number" || typeof lat !== "number" || typeof lng !== "number" || sst < 10 || sst > 40) continue;
    if (typeof r[iT] === "string") asOf = (r[iT] as string).slice(0, 10);
    const anom = iAnom >= 0 && typeof r[iAnom] === "number" ? Math.round((r[iAnom] as number) * 100) / 100 : null;
    points.push({ lat, lng, sst: Math.round(sst * 100) / 100, anom });
  }
  if (points.length < 20 || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new IntelFetchError("ERDDAP tidak mengirim cukup titik suhu");
  return { id: "sst", source_id: "oisst", as_of: asOf, fetched_at: fetchedAt, data: { points } };
}

export function fetchSst() {
  const q = encodeURI(`sst${BOX},anom${BOX}`);
  return fetchJson(`${DATASET}.json?${q}`, { fixture: "oisst-grid", timeoutMs: 8000 });
}
