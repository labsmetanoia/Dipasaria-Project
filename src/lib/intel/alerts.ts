// Price alerts and the weekly summary. The rules are plain and listed here; each alert says which value set it off,
// from which source and on which date. Out-of-date values never set off an alert.
import type { IntelAlertEvent, IntelAlertKind, IntelAlertRule, IntelObservation, IntelSeries } from "@/lib/types";
import type { Repo } from "@/lib/data/repo";
import { addDays, formatDate, nowJakarta } from "@/lib/format";
import { lookBack, project } from "./forecast";
import { isStale } from "./signals";
import { LEVEL_LABEL, sourceInfo } from "./sources";

export const ALERT_KIND_LABEL: Record<IntelAlertKind, string> = {
  above: "Harga mencapai atau melewati batas atas",
  below: "Harga turun sampai atau di bawah batas bawah",
  move: "Harga berubah sekian persen",
  extreme: "Harga tertinggi atau terendah baru",
  unusual: "Pergerakan di luar rentang yang biasa",
};
export const MOVE_WINDOWS = [7, 14, 28];
export const EXTREME_WINDOWS = [28, 90, 365];
/** History loaded for one evaluation: the longest window, and enough for the "unusual move" back-test. */
export const ALERT_HISTORY_DAYS = 400;

const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const pct = (x: number) => `${(Math.abs(x) * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
export const seriesLabel = (s: Pick<IntelSeries, "name" | "level" | "region_name">) => `${s.name}, ${LEVEL_LABEL[s.level].toLowerCase()}, ${s.region_name}`;

/** What a rule watches, in words. */
export function ruleText(r: Pick<IntelAlertRule, "kind" | "threshold" | "window_days">): string {
  switch (r.kind) {
    case "above": return `mencapai ${rp(r.threshold ?? 0)} atau lebih`;
    case "below": return `turun sampai ${rp(r.threshold ?? 0)} atau kurang`;
    case "move": return `berubah ${r.threshold ?? 0}% atau lebih dalam ${r.window_days} hari`;
    case "extreme": return `tertinggi atau terendah baru dalam ${r.window_days} hari`;
    case "unusual": return "bergerak di luar rentang yang diproyeksikan seminggu sebelumnya";
  }
}

export interface RuleCheck { condition: boolean; title: string; body: string; value: number; as_of: string }

/** Whether the rule's condition holds on the latest fresh value. Null when there is no fresh value or too little
 * history to tell. `obs` are the values of the rule's series. */
export function checkRule(rule: Pick<IntelAlertRule, "kind" | "threshold" | "window_days">, series: IntelSeries, obs: Array<Pick<IntelObservation, "as_of" | "value">>, today: string): RuleCheck | null {
  const xs = [...obs].sort((a, b) => a.as_of.localeCompare(b.as_of));
  const last = xs[xs.length - 1];
  if (!last || isStale(series, last.as_of, today)) return null;
  const name = seriesLabel(series), src = sourceInfo(series.source_id);
  const tail = `Sumber: ${src ? src.name : series.source_id}, ${formatDate(last.as_of, "short")}.`;
  const base = { value: last.value, as_of: last.as_of };
  if (rule.kind === "above" || rule.kind === "below") {
    const t = rule.threshold ?? 0;
    const condition = rule.kind === "above" ? last.value >= t : last.value <= t;
    return { ...base, condition, title: `${name}: ${rp(last.value)}, ${rule.kind === "above" ? "sudah mencapai batas atas" : "sudah menyentuh batas bawah"} ${rp(t)}`, body: tail };
  }
  if (rule.kind === "move") {
    // the value from `window_days` earlier: the latest one on or before that day, not older than twice the window
    const from = addDays(last.as_of, -rule.window_days);
    const then = xs.filter((o) => o.as_of <= from && o.as_of >= addDays(from, -rule.window_days)).at(-1);
    if (!then) return null;
    const change = last.value / then.value - 1;
    return { ...base, condition: Math.abs(change) * 100 >= (rule.threshold ?? 0), title: `${name}: ${change >= 0 ? "naik" : "turun"} ${pct(change)} dalam ${rule.window_days} hari, menjadi ${rp(last.value)}`, body: `Dari ${rp(then.value)} pada ${formatDate(then.as_of, "short")}. ${tail}` };
  }
  if (rule.kind === "extreme") {
    const win = xs.filter((o) => o.as_of >= addDays(last.as_of, -rule.window_days) && o.as_of < last.as_of);
    if (win.length < 5) return null;
    const hi = Math.max(...win.map((o) => o.value)), lo = Math.min(...win.map((o) => o.value));
    const high = last.value > hi, low = last.value < lo;
    return { ...base, condition: high || low, title: `${name}: ${rp(last.value)}, ${low ? "terendah" : "tertinggi"} dalam ${rule.window_days} hari`, body: `Rentang ${rule.window_days} hari sebelumnya ${rp(lo)} sampai ${rp(hi)}. ${tail}` };
  }
  const lb = lookBack(series, xs, today);
  if (!lb) return null;
  return { ...base, condition: !lb.inside, title: `${name}: ${rp(lb.actual)}, di luar rentang yang biasa (${rp(lb.low)} sampai ${rp(lb.high)})`, body: `Rentang itu diproyeksikan dari data sampai ${formatDate(lb.madeOn, "short")}; 8 dari 10 pergerakan seminggu jatuh di dalamnya. ${tail}` };
}

export interface AlertRun { checked: number; fired: IntelAlertEvent[]; sent: boolean }

/** Checks every active rule once. A rule fires when its condition is true and it is armed; it is armed again when the
 * condition stops being true. Safe to call several times a day. Returns null when the tables are not there yet.
 * `send` posts new alerts to the owner's chat channel; without it they are only recorded. */
export async function runAlerts(repo: Repo, today: string = nowJakarta().date, send?: (text: string) => Promise<void>): Promise<AlertRun | null> {
  let rules: IntelAlertRule[];
  try { rules = (await repo.listIntelAlertRules()).filter((r) => r.active); } catch { return null; }
  if (rules.length === 0) return { checked: 0, fired: [], sent: false };
  const ids = [...new Set(rules.map((r) => r.series_id))];
  const [series, obs] = await Promise.all([repo.listIntelSeries({ ids }), repo.listIntelObservations(ids, addDays(today, -ALERT_HISTORY_DAYS))]);
  const byId = new Map(series.map((s) => [s.id, s]));
  const sent = send !== undefined;
  const toFire: Array<Omit<IntelAlertEvent, "id" | "created_at">> = [];
  let checked = 0;
  for (const r of rules) {
    const s = byId.get(r.series_id);
    const c = s ? checkRule(r, s, obs.filter((o) => o.series_id === r.series_id), today) : null;
    if (!c) continue;
    checked++;
    if (c.condition && r.armed) {
      toFire.push({ rule_id: r.id, series_id: r.series_id, fired_on: today, title: c.title, body: c.body, value: c.value, as_of: c.as_of, sent });
      await repo.updateIntelAlertRule(r.id, { armed: false, last_fired_on: today });
    } else if (!c.condition && !r.armed) await repo.updateIntelAlertRule(r.id, { armed: true });
  }
  const fired = await repo.addIntelAlertEvents(toFire);
  if (fired.length && send) await send(`Peringatan harga (${fired.length})\n${fired.map((e) => `• ${e.title}`).join("\n")}`);
  return { checked, fired, sent };
}

export interface WeekMove { label: string; from: number; to: number; change: number; as_of: string }

/** The week in a few lines: the largest moves among the followed national prices, alerts that fired, and any
 * projection that calls a direction. Deterministic text built from the stored values; no model writes it. */
export function weeklySummary(inp: { today: string; series: IntelSeries[]; obs: IntelObservation[]; events: Array<Pick<IntelAlertEvent, "title" | "fired_on">> }): { text: string; moves: WeekMove[] } {
  const moves: WeekMove[] = [];
  const calls: string[] = [];
  for (const s of inp.series) {
    if (s.cadence !== "daily" || s.region_kind !== "national" || s.unit !== "Rp/kg") continue;
    const xs = inp.obs.filter((o) => o.series_id === s.id).sort((a, b) => a.as_of.localeCompare(b.as_of));
    const last = xs.at(-1);
    if (!last || isStale(s, last.as_of, inp.today)) continue;
    const then = xs.filter((o) => o.as_of <= addDays(last.as_of, -7) && o.as_of >= addDays(last.as_of, -11)).at(-1);
    if (then) moves.push({ label: seriesLabel(s), from: then.value, to: last.value, change: last.value / then.value - 1, as_of: last.as_of });
    const p = project(s, xs, inp.today);
    if (p.ok && p.p.direction !== "flat") calls.push(`${seriesLabel(s)}: proyeksi ${p.p.direction === "up" ? "naik" : "turun"} ke sekitar ${rp(p.p.value)} (${rp(p.p.low)} sampai ${rp(p.p.high)}) pada ${formatDate(p.p.target, "short")}`);
  }
  moves.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const big = moves.filter((m) => Math.abs(m.change) >= 0.01).slice(0, 5);
  const week = inp.events.filter((e) => e.fired_on > addDays(inp.today, -7));
  const out = [`Ringkasan pasar mingguan · ${formatDate(inp.today, "long")}`];
  if (!moves.length) out.push("Belum ada harga segar untuk dibandingkan dengan minggu lalu.");
  else if (!big.length) out.push(`Harga tenang: tidak ada dari ${moves.length} harga yang diikuti berubah 1% atau lebih dalam seminggu.`);
  else { out.push(`Pergerakan terbesar dalam seminggu (dari ${moves.length} harga yang diikuti):`); for (const m of big) out.push(`• ${m.label}: ${m.change >= 0 ? "naik" : "turun"} ${pct(m.change)}, ${rp(m.from)} → ${rp(m.to)}`); }
  if (week.length) { out.push(`Peringatan yang muncul minggu ini (${week.length}):`); for (const e of week.slice(0, 5)) out.push(`• ${e.title}`); }
  if (calls.length) { out.push("Proyeksi 7 hari (petunjuk untuk diperiksa, bukan kepastian):"); for (const c of calls.slice(0, 5)) out.push(`• ${c}`); }
  return { text: out.join("\n"), moves };
}
