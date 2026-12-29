// Seasonal view: values by calendar month, one line per year. Pure helpers.
import type { IntelObservation } from "@/lib/types";

/** year → 12 values (January first); null where there is no value. */
export type YearTable = Record<number, Array<number | null>>;

export function byMonth(obs: Array<Pick<IntelObservation, "as_of" | "value">>): YearTable {
  const out: YearTable = {};
  for (const o of obs) {
    const y = Number(o.as_of.slice(0, 4)), m = Number(o.as_of.slice(5, 7)) - 1;
    (out[y] ??= Array<number | null>(12).fill(null))[m] = o.value;
  }
  return out;
}

/** Mean per month of a daily series; a month needs at least `min` values to count. */
export function monthlyMean(obs: Array<Pick<IntelObservation, "as_of" | "value">>, min = 10): Array<{ as_of: string; value: number }> {
  const g = new Map<string, number[]>();
  for (const o of obs) (g.get(o.as_of.slice(0, 7)) ?? g.set(o.as_of.slice(0, 7), []).get(o.as_of.slice(0, 7))!).push(o.value);
  return [...g].filter(([, v]) => v.length >= min).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ as_of: `${k}-01`, value: Math.round(v.reduce((a, b) => a + b, 0) / v.length) }));
}

/** Rp per kg implied by a month's landing value and volume (an estimate: all species and sizes together). */
export function impliedPrice(volume: Array<Pick<IntelObservation, "as_of" | "value">>, value: Array<Pick<IntelObservation, "as_of" | "value">>): Array<{ as_of: string; value: number }> {
  const kg = new Map(volume.map((o) => [o.as_of, o.value]));
  return value.filter((o) => (kg.get(o.as_of) ?? 0) > 0).map((o) => ({ as_of: o.as_of, value: Math.round(o.value / kg.get(o.as_of)!) }));
}

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const monthName = (m: number) => MONTHS[m] ?? "";

/** Lowest and highest complete month of a year (the running month is left out when `skip` names it). */
export function extremes(t: YearTable, year: number, skip?: { year: number; month: number }): { low: { month: number; value: number }; high: { month: number; value: number } } | null {
  const row = t[year];
  if (!row) return null;
  const xs = row.map((value, month) => ({ month, value })).filter((x): x is { month: number; value: number } => x.value !== null && !(skip && skip.year === year && skip.month === x.month));
  if (xs.length < 6) return null;
  const sorted = [...xs].sort((a, b) => a.value - b.value);
  return { low: sorted[0], high: sorted[sorted.length - 1] };
}
