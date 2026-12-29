// Short-range price projections with a back-test. Pure functions.
//
// How a projection is made, so that it can be trusted no further than it deserves:
// 1. A handful of plain methods each "project" the price 7 days ahead from many past days, as if those days were today.
// 2. The first half of those trials picks the method with the smallest error. The second half, which took no part in
//    the choice, scores it. If it does not beat "the price stays the same" there, "stays the same" is used instead.
// 3. The range shown is where 8 in 10 of the second-half outcomes fell, relative to what was projected.
// 4. A direction ("up" or "down") is named only after at least 60 such trials in which its calls were mostly right.
// A projection is a lead to check, never a fact: it knows nothing about weather, holidays or policy.
import type { IntelObservation, IntelSeries } from "@/lib/types";
import { addDays } from "@/lib/format";
import { STALE_AFTER_DAYS } from "./sources";

export const HORIZON_DAYS = 7;
/** Values needed before a projection is tried, and held-out trials needed before it is shown. */
export const MIN_POINTS = 60;
export const MIN_TESTS = 20;
/** History a method may look at before the first trial. */
const WARM_UP = 25;
/** A method must beat "stays the same" by this share of its error on the held-out trials to replace it. */
export const MIN_SKILL = 0.05;
/** "Up" or "down" is said only when the method's past calls of at least 0.5% were right this often, at least this many times. */
export const MIN_DIRECTION_RATE = 0.6;
export const MIN_DIRECTION_CALLS = 10;
/** ...and only with this many held-out trials (about six months of daily prices): fewer can all sit in one rising or
 * falling stretch, where any method that follows the trend looks right. */
export const MIN_DIRECTION_TESTS = 60;
/** A price counts as outside last week's range only when it passes the edge by more than this share. */
export const RANGE_TOLERANCE = 0.005;

type Method = { id: string; label: string; run: (h: number[], steps: number) => number };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const ses = (alpha: number) => (h: number[]) => { let l = h[0]; for (let i = 1; i < h.length; i++) l = alpha * h[i] + (1 - alpha) * l; return l; };
const drift = (back: number, damp: number) => (h: number[], steps: number) => { const n = h.length - 1; return h[n] + damp * steps * ((h[n] - h[n - back]) / back); };

export const NAIVE: Method = { id: "naive", label: "Harga tetap", run: (h) => h[h.length - 1] };
export const METHODS: Method[] = [
  NAIVE,
  { id: "mean5", label: "Rata-rata 5 nilai terakhir", run: (h) => mean(h.slice(-5)) },
  { id: "ses30", label: "Perataan eksponensial (lambat)", run: ses(0.3) },
  { id: "ses60", label: "Perataan eksponensial (cepat)", run: ses(0.6) },
  { id: "drift10", label: "Arah 10 nilai terakhir", run: drift(10, 1) },
  { id: "drift20", label: "Arah 20 nilai terakhir", run: drift(20, 1) },
  { id: "drift10h", label: "Arah 10 nilai terakhir, diredam separuh", run: drift(10, 0.5) },
];

export interface Projection {
  method: string;
  methodLabel: string;
  horizonDays: number;
  last: { d: string; v: number };
  target: string;
  value: number;
  /** where 8 in 10 held-out outcomes fell, applied to this projection */
  low: number;
  high: number;
  change: number;
  /** mean absolute error of the method on the held-out trials, as a share of the price */
  error: number;
  /** the same for "stays the same" */
  naiveError: number;
  /** share of the "stays the same" error the method removes on the held-out trials (0 when "stays the same" is used) */
  skill: number;
  tests: number;
  /** held-out trials in which the method called a move of at least 0.5%, and how many of those went that way */
  directionCalls: number;
  directionHits: number;
  /** "up" or "down" only when the whole range lies on one side of today's price AND past calls were right often
   * enough over enough held-out trials */
  direction: "up" | "down" | "flat";
}
export type ProjectionResult = { ok: true; p: Projection } | { ok: false; reason: "short" | "stale" | "gappy" | "few_tests"; have: number; need: number };

const quantile = (sorted: number[], q: number) => { const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); };
const median = (xs: number[]) => quantile([...xs].sort((a, b) => a - b), 0.5);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

interface Trial { /** outcome / projection - 1 */ r: number; /** projected move from the price on the day */ called: number; /** the move that happened */ moved: number }
/** Trials of one method: for each past day t, what it projected `steps` values ahead and what happened. */
function trials(m: Method, v: number[], steps: number, from: number, to: number): Trial[] {
  const out: Trial[] = [];
  for (let t = from; t <= to; t++) { const f = m.run(v.slice(0, t + 1), steps); if (f > 0) out.push({ r: v[t + steps] / f - 1, called: f / v[t] - 1, moved: v[t + steps] / v[t] - 1 }); }
  return out;
}
/** Mean absolute error as a share of the outcome. */
const mae = (ts: Trial[]) => mean(ts.map((t) => Math.abs(t.r) / (1 + t.r)));

/** Projects a daily price series `HORIZON_DAYS` ahead. `obs` are the values of one series, in any order. */
export function project(series: Pick<IntelSeries, "cadence">, obs: Array<Pick<IntelObservation, "as_of" | "value">>, today: string): ProjectionResult {
  const xs = obs.filter((o) => o.value > 0).sort((a, b) => a.as_of.localeCompare(b.as_of));
  if (series.cadence !== "daily" || xs.length < MIN_POINTS) return { ok: false, reason: "short", have: xs.length, need: MIN_POINTS };
  const last = xs[xs.length - 1];
  if (days(last.as_of, today) > STALE_AFTER_DAYS.daily) return { ok: false, reason: "stale", have: xs.length, need: MIN_POINTS };
  // how many values make up 7 days: markets that report on weekdays only give 5
  const recent = xs.slice(-31);
  const gap = median(recent.slice(1).map((o, i) => days(recent[i].as_of, o.as_of)));
  if (gap > 3) return { ok: false, reason: "gappy", have: xs.length, need: MIN_POINTS };
  const steps = Math.max(1, Math.round(HORIZON_DAYS / Math.max(1, gap)));
  const v = xs.map((o) => o.value);
  const first = WARM_UP, lastOrigin = v.length - 1 - steps, split = first + Math.floor((lastOrigin - first + 1) / 2);
  if (lastOrigin - split + 1 < MIN_TESTS) return { ok: false, reason: "few_tests", have: Math.max(0, lastOrigin - split + 1), need: MIN_TESTS };
  // choose on the first half, score on the second
  let best = NAIVE, bestErr = Infinity;
  for (const m of METHODS) { const e = mae(trials(m, v, steps, first, split - 1)); if (e < bestErr - 1e-12) { best = m; bestErr = e; } }
  const naiveHeld = trials(NAIVE, v, steps, split, lastOrigin);
  let held = best === NAIVE ? naiveHeld : trials(best, v, steps, split, lastOrigin);
  let skill = best === NAIVE ? 0 : 1 - mae(held) / (mae(naiveHeld) || Infinity);
  if (best !== NAIVE && !(skill >= MIN_SKILL)) { best = NAIVE; held = naiveHeld; skill = 0; }
  const sorted = held.map((t) => t.r).sort((a, b) => a - b);
  const calls = held.filter((t) => Math.abs(t.called) >= 0.005);
  const hits = calls.filter((t) => t.called * t.moved > 0).length;
  const proven = held.length >= MIN_DIRECTION_TESTS && calls.length >= MIN_DIRECTION_CALLS && hits / calls.length >= MIN_DIRECTION_RATE;
  const value = best.run(v, steps);
  // when the method ran consistently low or high in the trials, the range sits to one side of its projection: the
  // range is stretched to include the projected value rather than show a number outside its own range
  const low = Math.min(value, value * (1 + quantile(sorted, 0.1))), high = Math.max(value, value * (1 + quantile(sorted, 0.9)));
  return {
    ok: true,
    p: {
      method: best.id, methodLabel: best.label, horizonDays: HORIZON_DAYS, last: { d: last.as_of, v: last.value }, target: addDays(last.as_of, HORIZON_DAYS),
      value: Math.round(value), low: Math.round(low), high: Math.round(high), change: value / last.value - 1,
      error: mae(held), naiveError: mae(naiveHeld), skill, tests: held.length, directionCalls: calls.length, directionHits: hits,
      direction: !proven ? "flat" : low > last.value ? "up" : high < last.value ? "down" : "flat",
    },
  };
}

export interface LookBack { madeOn: string; low: number; high: number; actual: number; asOf: string; inside: boolean }

/** The range that would have been projected one horizon ago, against what the price did: a move outside it is unusual
 * for this series. Null when there was too little history then. */
export function lookBack(series: Pick<IntelSeries, "cadence">, obs: Array<Pick<IntelObservation, "as_of" | "value">>, today: string): LookBack | null {
  const xs = obs.filter((o) => o.value > 0).sort((a, b) => a.as_of.localeCompare(b.as_of));
  const last = xs[xs.length - 1];
  if (!last || days(last.as_of, today) > STALE_AFTER_DAYS.daily) return null;
  const cut = xs.filter((o) => o.as_of <= addDays(last.as_of, -HORIZON_DAYS));
  const then = cut[cut.length - 1];
  if (!then || days(then.as_of, last.as_of) > HORIZON_DAYS + 3) return null;
  const r = project(series, cut, then.as_of);
  if (!r.ok) return null;
  return { madeOn: then.as_of, low: r.p.low, high: r.p.high, actual: last.value, asOf: last.as_of, inside: last.value >= r.p.low * (1 - RANGE_TOLERANCE) && last.value <= r.p.high * (1 + RANGE_TOLERANCE) };
}

export interface MonthStep { from: string; to: string; change: number }

/** What happened between this calendar month and the next one in earlier years of a monthly series: the record, not a
 * projection. `today`'s month is the "from" month; only pairs with both months present are returned. */
export function nextMonthRecord(obs: Array<Pick<IntelObservation, "as_of" | "value">>, today: string): { steps: MonthStep[]; up: number; down: number } {
  const byMonth = new Map(obs.map((o) => [o.as_of.slice(0, 7), o.value]));
  const m = Number(today.slice(5, 7)), y = Number(today.slice(0, 4));
  const steps: MonthStep[] = [];
  for (let year = y - 6; year < y; year++) {
    const from = `${year}-${String(m).padStart(2, "0")}`, to = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
    const a = byMonth.get(from), b = byMonth.get(to);
    if (a && b && to < today.slice(0, 7)) steps.push({ from, to, change: b / a - 1 });
  }
  return { steps, up: steps.filter((s) => s.change > 0.005).length, down: steps.filter((s) => s.change < -0.005).length };
}
