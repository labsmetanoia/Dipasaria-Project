// Loads what the market-intelligence screens show: products with their links, the series and values for them, ports,
// the collection log, and the signals computed from all of it.
import type { IntelFetch, IntelLink, IntelObservation, IntelPlace, IntelReference, IntelSeries, Product } from "@/lib/types";
import type { Repo } from "@/lib/data/repo";
import { addDays, nowJakarta } from "@/lib/format";
import { effectiveLinks, type PippSpecies } from "./links";
import { comparableRef } from "./economy";
import { pihpsEnabled } from "./pihps";
import { computeSignals, isStale, type Signal } from "./signals";

export const HISTORY_DAYS = 120;

/** Reference prices, each pointed at a market series that is being collected; empty until the table exists. */
export const loadReferences = async (repo: Repo): Promise<IntelReference[]> => (await repo.listIntelReferences().catch(() => [])).map((r) => comparableRef(r, pihpsEnabled()));

/** PIPP species seen in the national daily or monthly list (the monthly list is longer), one entry per species code. */
export function pippSpecies(series: IntelSeries[]): PippSpecies[] {
  const m = new Map<string, PippSpecies>();
  for (const s of series) if (s.source_id === "pipp" && s.region_kind === "national" && s.level === "landing" && !m.has(s.commodity_key)) m.set(s.commodity_key, { key: s.commodity_key, name: s.name, latin: s.latin_name });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "id"));
}

export interface IntelData {
  today: string;
  products: Product[];
  links: Map<string, { links: IntelLink[]; suggested: boolean }>;
  species: PippSpecies[];
  series: IntelSeries[];
  obs: IntelObservation[];
  places: IntelPlace[];
  fetches: IntelFetch[];
  signals: Signal[];
  notes: string[];
}

/** Series that belong to a linked commodity (all levels and regions), plus the national landing volume and value. */
export function seriesForLinks(all: IntelSeries[], links: Array<Pick<IntelLink, "source_id" | "commodity_key">>): IntelSeries[] {
  const keys = new Set(links.map((l) => `${l.source_id}|${l.commodity_key}`));
  return all.filter((s) => keys.has(`${s.source_id}|${s.commodity_key}`) || s.level === "landing_volume" || s.level === "landing_value");
}

export async function loadIntel(repo: Repo, opts: { withSignals?: boolean } = {}): Promise<IntelData> {
  const today = nowJakarta().date;
  const [products, saved, allSeries, places, fetches, settings] = await Promise.all([repo.getProducts({ includeInactive: true }), repo.listIntelLinks(), repo.listIntelSeries(), repo.listIntelPlaces(), repo.listIntelFetches(addDays(today, -14)), repo.getSettings()]);
  const species = pippSpecies(allSeries);
  const active = products.filter((p) => p.is_active);
  const links = effectiveLinks(active, saved, species);
  const allLinks = [...links.values()].flatMap((x) => x.links);
  const refKeys = opts.withSignals ? (await loadReferences(repo)).map((r) => ({ source_id: r.source_id, commodity_key: r.commodity_key })) : [];
  const series = seriesForLinks(allSeries, [...allLinks, ...refKeys]);
  const obs = await repo.listIntelObservations(series.map((s) => s.id), addDays(today, -HISTORY_DAYS));
  let signals: Signal[] = [], notes: string[] = [];
  if (opts.withSignals) {
    const [purchases, demand, references] = await Promise.all([repo.listPurchases({ from: addDays(today, -28), to: today }), repo.productDemand(addDays(today, -56), today), loadReferences(repo)]);
    ({ signals, notes } = computeSignals({ today, products: active, links: new Map([...links].map(([k, v]) => [k, v.links])), series, obs, purchases, demand, transportPerKg: settings.intel_transport_per_kg ?? 2000, references }));
  }
  return { today, products, links, species, series, obs, places, fetches, signals, notes };
}

/** Latest value of a series and whether it is stale. */
export function latestOf(s: IntelSeries, obs: IntelObservation[], today: string): { o: IntelObservation | null; stale: boolean } {
  let o: IntelObservation | null = null;
  for (const x of obs) if (x.series_id === s.id && (!o || x.as_of > o.as_of)) o = x;
  return { o, stale: o ? isStale(s, o.as_of, today) : true };
}
