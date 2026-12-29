// Economy view helpers (pure): food-price changes from monthly series, reference prices against the market, and
// trade by HS code per year.
import type { IntelObservation, IntelReference, IntelSeries, IntelTradeRow } from "@/lib/types";

export interface FoodRow { key: string; name: string; unit: string; month: string; value: number; mom: number | null; yoy: number | null; running: number | null }

/** Latest complete month per food, with the change on the month before and on the same month a year earlier. */
export function foodTable(series: IntelSeries[], obs: IntelObservation[], today: string): { rows: FoodRow[]; month: string | null; medianYoy: number | null; rose: number; compared: number } {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const shift = (m: string, by: number) => { const d = new Date(`${m}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 10); };
  const rows: FoodRow[] = [];
  for (const s of series) {
    const mine = new Map(obs.filter((o) => o.series_id === s.id).map((o) => [o.as_of, o.value]));
    const complete = [...mine.keys()].filter((m) => m < thisMonth).sort();
    const month = complete.at(-1);
    if (!month) continue;
    const v = mine.get(month)!, prev = mine.get(shift(month, -1)), year = mine.get(shift(month, -12));
    rows.push({ key: s.commodity_key, name: s.name, unit: s.unit, month, value: v, mom: prev ? v / prev - 1 : null, yoy: year ? v / year - 1 : null, running: mine.get(thisMonth) ?? null });
  }
  const month = rows.map((r) => r.month).sort().at(-1) ?? null;
  const same = rows.filter((r) => r.month === month && r.yoy !== null);
  // the median, not the mean: one or two volatile foods (chillies) would otherwise set the figure
  const sorted = same.map((r) => r.yoy!).sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length < 5 ? null : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { rows, month, medianYoy: median, rose: sorted.filter((x) => x > 0).length, compared: sorted.length };
}

/** Consumer reference prices saved against Bank Indonesia's series are compared with the same food at Kemendag while
 * Bank Indonesia is switched off. Producer prices have no such stand-in and stay without a market price. */
export function comparableRef(r: IntelReference, pihpsOn: boolean): IntelReference {
  const key = ({ com_7: "27", com_10: "25" } as Record<string, string>)[r.commodity_key];
  return !pihpsOn && r.source_id === "pihps" && r.level === "retail_traditional" && key ? { ...r, source_id: "sp2kp", commodity_key: key, level: "consumer" } : r;
}

export interface ReferenceRow { ref: IntelReference; market: number | null; as_of: string | null; stale: boolean; gap: number | null; breach: boolean }

/** Each reference price next to the latest market value of its series (national, daily). A floor is breached when the
 * market is below it; a ceiling when the market is above it. An out-of-date market value is shown but gets no verdict. */
export function referenceTable(refs: IntelReference[], latest: (r: IntelReference) => { value: number; as_of: string; stale?: boolean } | null): ReferenceRow[] {
  return refs.map((ref) => {
    const m = latest(ref);
    const stale = m?.stale === true;
    const gap = m && !stale ? m.value / ref.value - 1 : null;
    return { ref, market: m?.value ?? null, as_of: m?.as_of ?? null, stale, gap, breach: gap !== null && (ref.kind === "floor" ? gap < 0 : gap > 0) };
  });
}

export interface TradeLine { hs: string; flow: "X" | "M"; years: Array<{ period: string; value_usd: number; net_kg: number | null; unit: number | null }>; yoy: number | null }

/** World totals per HS code and flow, oldest year first, with USD per kg and the change of the latest year. */
export function tradeTable(rows: IntelTradeRow[]): TradeLine[] {
  const g = new Map<string, TradeLine>();
  for (const r of rows.filter((x) => x.partner_code === 0).sort((a, b) => a.period.localeCompare(b.period))) {
    const k = `${r.hs}|${r.flow}`;
    const line = g.get(k) ?? g.set(k, { hs: r.hs, flow: r.flow, years: [], yoy: null }).get(k)!;
    line.years.push({ period: r.period, value_usd: r.value_usd, net_kg: r.net_kg, unit: r.net_kg ? r.value_usd / r.net_kg : null });
  }
  for (const l of g.values()) {
    const a = l.years.at(-1), b = l.years.at(-2);
    l.yoy = a && b && b.value_usd > 0 && Number(a.period) === Number(b.period) + 1 ? a.value_usd / b.value_usd - 1 : null;
  }
  return [...g.values()];
}

/** One CSV cell: quoted when needed, and text that a spreadsheet would run as a formula is made inert. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "number" ? String(v) : String(v);
  if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csv = (header: string[], rows: unknown[][]) => [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
