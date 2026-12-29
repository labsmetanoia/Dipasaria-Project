// The daily collection: a list of small tasks (one outside call each), run in order within a time budget, each logged
// once per Jakarta day. A call that hits the budget stops and reports what is left; the scheduled job calls again.
// A task that worked today is skipped; one that failed or came back empty is tried again, up to MAX_ATTEMPTS a day.
import type { IntelFetch, IntelObservation, IntelSeries } from "@/lib/types";
import type { Repo } from "@/lib/data/repo";
import { addDays, nowJakarta } from "@/lib/format";
import { IntelFetchError } from "./http";
import { effectiveLinks } from "./links";
import { pippSpecies } from "./view";
import { fetchSst, parseSst } from "./oisst";
import { fetchTrade, parseTrade } from "./comtrade";
import { bpsKey, catalogueLayer, fetchIndicators, fetchSubjects, fetchTable, fetchVariables, pickVariables, tablesLayer, type BpsCatalogue, type BpsTable } from "./bps";
import { fetchPihps, fetchPihpsFood, fetchPihpsMonthly, parsePihps, parsePihpsFood, parsePihpsMonthly, PIHPS_COMMODITIES, PIHPS_FOODS, PIHPS_LEVELS, pihpsEnabled } from "./pihps";
import { parseArrivals, parseNational, parsePortPlaces, parsePorts, parseVolume, pipp } from "./pipp";
import { fetchSp2kp, parseSp2kp, SP2KP_ALL } from "./sp2kp";

export interface IntelTask { key: string; source_id: string; run: () => Promise<number>; timeoutMs?: number }
/** A task that failed this many times today waits for tomorrow, so one broken source cannot hold up the rest. */
export const MAX_ATTEMPTS = 3;
export interface RunReport { date: string; done: Array<{ task: string; status: IntelFetch["status"]; rows: number; error?: string }>; remaining: number }

/** Days of history fetched the first time a dated series is collected (PIHPS and SP2KP accept a date range). */
export const BACKFILL_DAYS = 120;
/** SP2KP is one small national series per commodity, so two years are fetched the first time (seasonal view). */
export const BACKFILL_DAYS_SP2KP = 730;
export const MONTHLY_SINCE = "2024-01-01";
/** A call to a source may take this long; a task is only started when it can finish inside the budget. */
const TASK_MS = 6500;

async function save(repo: Repo, p: { series: IntelSeries[]; obs: IntelObservation[] }): Promise<number> {
  if (p.series.length) await repo.upsertIntelSeries(dedupe(p.series));
  // one value per series and date: a source can list the same port twice, and the database refuses such a batch
  const obs = [...new Map(p.obs.map((o) => [`${o.series_id}|${o.as_of}`, o])).values()];
  return obs.length ? repo.upsertIntelObservations(obs) : 0;
}
const dedupe = (xs: IntelSeries[]) => [...new Map(xs.map((s) => [s.id, s])).values()];

/** Start of the window for a dated feed: a short overlap when the series already has data, the backfill otherwise. */
async function windowStart(repo: Repo, sourceId: string, key: string, level: IntelSeries["level"], today: string): Promise<string> {
  const known = (await repo.listIntelSeries({ source_id: sourceId, commodity_keys: [key] })).filter((s) => s.level === level && s.region_kind === "national");
  const back = sourceId === "sp2kp" ? BACKFILL_DAYS_SP2KP : BACKFILL_DAYS;
  if (known.length === 0) return addDays(today, -back);
  const recent = await repo.listIntelObservations(known.slice(0, 1).map((s) => s.id), addDays(today, -back));
  // fewer points than a third of the window means the long backfill has not happened yet
  return recent.length > back / 4 ? addDays(today, -10) : addDays(today, -back);
}

export async function intelTasks(repo: Repo, today: string): Promise<IntelTask[]> {
  const now = () => new Date().toISOString();
  const tasks: IntelTask[] = [
    { key: "pipp:national:daily", source_id: "pipp", run: async () => save(repo, parseNational(await pipp.national("Harian"), "Harian", today, now())) },
    { key: "pipp:national:monthly", source_id: "pipp", run: async () => save(repo, parseNational(await pipp.national("Bulanan"), "Bulanan", today, now())) },
    { key: "pipp:ports", source_id: "pipp", run: async () => repo.upsertIntelPlaces(parsePortPlaces(await pipp.ports(), now())) },
    { key: "pipp:arrivals", source_id: "pipp", timeoutMs: 8500, run: async () => save(repo, parseArrivals(await pipp.arrivals(), today, now())) },
    { key: "oisst:grid", source_id: "oisst", run: async () => { const layer = parseSst(await fetchSst(), now()); await repo.putIntelLayer(layer); return layer.data.points.length; } },
  ];
  // landing price per port, for each PIPP species a product is linked to (saved or suggested)
  const [products, saved, national] = await Promise.all([repo.getProducts(), repo.listIntelLinks(), repo.listIntelSeries({ source_id: "pipp" })]);
  const species = pippSpecies(national);
  const linked = new Set<string>();
  for (const { links } of effectiveLinks(products, saved, species).values()) for (const l of links) if (l.source_id === "pipp") linked.add(l.commodity_key);
  for (const key of [...linked].sort()) {
    const sp = species.find((s) => s.key === key) ?? { key, name: `Jenis ${key}`, latin: null };
    tasks.push({ key: `pipp:port:${key}:monthly`, source_id: "pipp", run: async () => save(repo, parsePorts(await pipp.byPort(key, "Bulanan"), sp, "Bulanan", today, now())) });
  }
  const monday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  // Bank Indonesia: off by default, because its site refuses automated requests (see pihpsEnabled).
  if (pihpsEnabled()) {
    for (const c of PIHPS_COMMODITIES) for (const l of PIHPS_LEVELS) {
      tasks.push({ key: `pihps:${c.key}:${l.level}`, source_id: "pihps", run: async () => save(repo, parsePihps(await fetchPihps(c.key, l.id, await windowStart(repo, "pihps", c.key, l.level, today), today), c, l.level, now())) });
    }
    // Monthly national averages since 2024 for the seasonal view: on Mondays, or while they have never been collected.
    const monthlyHave = new Set((await repo.listIntelSeries({ source_id: "pihps", commodity_keys: PIHPS_COMMODITIES.map((c) => c.key) })).filter((s) => s.cadence === "monthly").map((s) => s.level));
    for (const l of PIHPS_LEVELS) if (monday || !monthlyHave.has(l.level)) tasks.push({ key: `pihps:monthly:${l.level}`, source_id: "pihps", timeoutMs: 8500, run: async () => save(repo, parsePihpsMonthly(await fetchPihpsMonthly(l.id, MONTHLY_SINCE, today), l.level, today, now())) });
    // The ten strategic foods (monthly, traditional markets): a food-price view while the official CPI needs a BPS key.
    const foodHave = (await repo.listIntelSeries({ source_id: "pihps", commodity_keys: PIHPS_FOODS.map((f) => f.key) })).length;
    if (monday || foodHave < PIHPS_FOODS.length) tasks.push({ key: "pihps:food:monthly", source_id: "pihps", timeoutMs: 8500, run: async () => save(repo, parsePihpsFood(await fetchPihpsFood(MONTHLY_SINCE, today), today, now())) });
  }
  // Trade by HS code for the last three complete years. An older year is asked for while it is missing. Last year is
  // published late and revised, so it is asked for during the first fill (while the year before it is missing) and
  // then on Mondays only: the keyless endpoint allows about three calls before a 20-minute pause, and an unpublished
  // year would otherwise come back empty three times a day. Skipped (not an error) until migration 029 has run.
  const trade = await repo.listIntelTrade().catch(() => null);
  if (trade) {
    const y = Number(today.slice(0, 4));
    const has = (year: number) => trade.some((t) => t.period === String(year));
    for (const year of [y - 1, y - 2, y - 3]) {
      if (year === y - 1 ? monday || !has(y - 2) : !has(year)) tasks.push({ key: `comtrade:${year}`, source_id: "comtrade", timeoutMs: 8500, run: async () => repo.upsertIntelTrade(parseTrade(await fetchTrade(String(year)), now())) });
    }
  }
  // BPS (official statistics): only once a key is set. Each list is asked for when it is missing and again on
  // Mondays, a few calls per task, so the whole week costs BPS a few dozen requests. The chain is subjects → the
  // tables of each subject → the numbers of each chosen table; a later link appears once the one before it is stored.
  if (bpsKey()) {
    const [ind, cat, tabs] = await Promise.all(["bps-indicators", "bps-catalogue", "bps-tables"].map((id) => repo.getIntelLayer(id).catch(() => null)));
    const catalogue = (cat?.data ?? null) as BpsCatalogue | null;
    const tables = ((tabs?.data as { tables?: BpsTable[] } | undefined)?.tables ?? []);
    if (monday || !ind) tasks.push({ key: "bps:indicators", source_id: "bps", timeoutMs: 8500, run: async () => { const l = await fetchIndicators(today, now()); await repo.putIntelLayer(l); return l.data.items.length; } });
    if (monday || !catalogue) tasks.push({ key: "bps:subjects", source_id: "bps", timeoutMs: 8500, run: async () => {
      const subjects = (await fetchSubjects()).slice(0, 3);
      const keep = new Set(subjects.map((s) => s.sub_id));
      const variables = (catalogue?.variables ?? []).filter((v) => keep.has(v.sub_id));
      await repo.putIntelLayer(catalogueLayer({ subjects, variables, checked: (catalogue?.checked ?? []).filter((id) => keep.has(id)), picked: pickVariables(variables) }, today, now()));
      return subjects.length;
    } });
    for (const s of catalogue?.subjects ?? []) {
      if (monday || !catalogue!.checked.includes(s.sub_id)) tasks.push({ key: `bps:vars:${s.sub_id}`, source_id: "bps", timeoutMs: 8500, run: async () => {
        const found = await fetchVariables(s.sub_id);
        const cur = ((await repo.getIntelLayer("bps-catalogue"))?.data ?? catalogue) as BpsCatalogue;
        const variables = [...new Map([...cur.variables.filter((v) => v.sub_id !== s.sub_id), ...found].map((v) => [v.var_id, v])).values()];
        await repo.putIntelLayer(catalogueLayer({ ...cur, variables, checked: [...new Set([...cur.checked, s.sub_id])], picked: pickVariables(variables) }, today, now()));
        return found.length;
      } });
    }
    for (const id of (catalogue?.picked ?? []).slice(0, 8)) {
      if (monday || !tables.some((t) => t.var_id === id)) tasks.push({ key: `bps:table:${id}`, source_id: "bps", timeoutMs: 8500, run: async () => {
        const t = await fetchTable(id, now());
        const cur = (((await repo.getIntelLayer("bps-tables"))?.data as { tables?: BpsTable[] } | undefined)?.tables ?? []);
        await repo.putIntelLayer(tablesLayer({ tables: [...cur.filter((x) => x.var_id !== id), t] }, today, now()));
        return t.rows.length;
      } });
    }
  }
  for (const v of SP2KP_ALL) {
    tasks.push({ key: `sp2kp:${v.key}`, source_id: "sp2kp", run: async () => save(repo, parseSp2kp(await fetchSp2kp(v.key, await windowStart(repo, "sp2kp", v.key, "consumer", today), today), v, now())) });
  }
  return tasks;
}

export async function runIntel(repo: Repo, opts: { budgetMs?: number; force?: boolean } = {}): Promise<RunReport> {
  const started = Date.now();
  const budget = opts.budgetMs ?? 9000;
  const today = nowJakarta().date;
  const report: RunReport = { date: today, done: [], remaining: 0 };
  const ran = new Set<string>();
  // Several passes: some tasks only exist once an earlier one has stored its result (per-port prices need the species
  // list; a BPS table needs the list of tables, which needs the list of subjects), so the list is built again after
  // a pass that did any work.
  for (let pass = 0; pass < 4; pass++) {
    const tasks = await intelTasks(repo, today);
    const log = await repo.listIntelFetches(today);
    const todays = new Map(log.filter((f) => f.run_date === today).map((f) => [f.task, f]));
    // not yet tried today first, then earlier failures with the fewest attempts; done or given-up tasks are skipped
    const todo = tasks
      .filter((t) => !ran.has(t.key))
      // "empty" is retried like an error: a source asked before it has today's figures answers with nothing
      .filter((t) => { const f = todays.get(t.key); return (opts.force && pass === 0) || !f || (f.status !== "ok" && (f.attempts ?? 1) < MAX_ATTEMPTS); })
      .sort((a, b) => (todays.get(a.key)?.attempts ?? 0) - (todays.get(b.key)?.attempts ?? 0));
    report.remaining = todo.length;
    const before = report.done.length;
    await runTasks(repo, todo, todays, today, started, budget, report, ran);
    if (report.done.length === before || report.remaining > 0) break;
  }
  return report;
}

async function runTasks(repo: Repo, todo: IntelTask[], todays: Map<string, IntelFetch>, today: string, started: number, budget: number, report: RunReport, ran: Set<string>) {
  for (const t of todo) {
    if (Date.now() - started + (t.timeoutMs ?? TASK_MS) > budget) break;
    ran.add(t.key);
    let entry: IntelFetch;
    const prev = todays.get(t.key);
    const attempts = (prev && prev.status !== "ok" ? (prev.attempts ?? 1) : 0) + 1;
    try {
      const rows = await t.run();
      entry = { task: t.key, run_date: today, source_id: t.source_id, status: rows > 0 ? "ok" : "empty", rows, error: null, at: new Date().toISOString(), attempts };
    } catch (e) {
      const known = e instanceof IntelFetchError;
      if (!known) console.error(`[intel] ${t.key}:`, e);
      entry = { task: t.key, run_date: today, source_id: t.source_id, status: "error", rows: 0, error: known ? e.message : "kesalahan saat menyimpan data", at: new Date().toISOString(), attempts };
    }
    await repo.logIntelFetch(entry);
    report.done.push({ task: t.key, status: entry.status, rows: entry.rows, ...(entry.error ? { error: entry.error } : {}) });
    report.remaining--;
  }
}

/** PIPP's monthly landing volume and value feed takes ~17 s, longer than a site request may run. The GitHub workflow
 * fetches it and posts the JSON here; it is checked and saved like any other task. */
export async function ingestVolume(repo: Repo, json: unknown): Promise<RunReport> {
  const today = nowJakarta().date;
  let entry: IntelFetch;
  try {
    const rows = await save(repo, parseVolume(json, today, new Date().toISOString()));
    entry = { task: "pipp:volume", run_date: today, source_id: "pipp", status: rows > 0 ? "ok" : "empty", rows, error: null, at: new Date().toISOString(), attempts: 1 };
  } catch (e) {
    entry = { task: "pipp:volume", run_date: today, source_id: "pipp", status: "error", rows: 0, error: e instanceof IntelFetchError ? e.message : "kesalahan saat menyimpan data", at: new Date().toISOString(), attempts: 1 };
  }
  await repo.logIntelFetch(entry);
  return { date: today, done: [{ task: entry.task, status: entry.status, rows: entry.rows, ...(entry.error ? { error: entry.error } : {}) }], remaining: 0 };
}
