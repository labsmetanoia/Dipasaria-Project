// Badan Pusat Statistik WebAPI: headline indicators (inflation among them) and production tables for fisheries and
// livestock. Off until BPS_API_KEY is set. Written from BPS's published API description (webapi.bps.go.id/documentation,
// read 23 December 2026); it could not be tried with a real key when written, so the first live collection is the test.
//
// BPS's terms: the key is secret (it travels in the address, so no address is ever logged or shown), screens that use
// the data carry the attribution below, business use needs BPS's approval, and requests must stay light (this module
// asks for a handful of lists once a week).
import type { IntelLayer } from "@/lib/types";
import { fetchJson, IntelFetchError } from "./http";

export const BPS_ATTRIBUTION = "Layanan ini menggunakan API Badan Pusat Statistik (BPS).";
export const BPS_PAGE = "https://www.bps.go.id/";
const BASE = "https://webapi.bps.go.id/v1/api";
/** The national domain. */
const DOMAIN = "0000";
/** Subjects whose production tables are followed, and how many tables per subject. */
export const BPS_SUBJECTS = /perikanan|peternakan/i;
export const BPS_TABLES_PER_SUBJECT = 4;
const PRODUCTION = /^produksi\b/i;

/** The key, or null when it is missing or not a plain token (it becomes part of an address). */
export function bpsKey(): string | null {
  const k = (process.env.BPS_API_KEY ?? "").trim();
  return /^[A-Za-z0-9]{16,80}$/.test(k) ? k : null;
}

export interface BpsIndicator { title: string; desc: string; source: string; value: number; unit: string; period: string | null }
export interface BpsSubject { sub_id: number; title: string }
export interface BpsVariable { var_id: number; title: string; unit: string; subject: string; sub_id: number }
export interface BpsPeriod { th_id: number; label: string }
export interface BpsRow { region: string; item: string; period: string; part: string; value: number }
export interface BpsTable { var_id: number; title: string; unit: string; subject: string; note: string; rows: BpsRow[]; fetched_at: string }
/** `checked` lists the subjects whose tables have been listed, so a subject without tables is not asked again daily. */
export interface BpsCatalogue { subjects: BpsSubject[]; variables: BpsVariable[]; checked: number[]; picked: number[] }

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | null => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : NaN; return Number.isFinite(n) ? n : null; };

/** A list answer: `data` is [page information, records]. "Nothing found" is an empty list, not an error. */
export function parseList(json: unknown): { page: number; pages: number; rows: Record<string, unknown>[] } {
  const j = json as { status?: unknown; data?: unknown; message?: unknown } | null;
  if (!j || typeof j !== "object") throw new IntelFetchError("format BPS berubah: jawaban bukan objek");
  if (j.status !== "OK") {
    if (Array.isArray(j.data) && Array.isArray(j.data[1]) && j.data[1].length === 0) return { page: 1, pages: 0, rows: [] };
    throw new IntelFetchError(`BPS menolak permintaan${typeof j.message === "string" ? `: ${j.message.slice(0, 80)}` : ""}`);
  }
  if (!Array.isArray(j.data) || j.data.length < 2 || !Array.isArray(j.data[1])) throw new IntelFetchError("format BPS berubah: daftar data tidak ditemukan");
  const info = (j.data[0] ?? {}) as { page?: unknown; pages?: unknown };
  return { page: num(info.page) ?? 1, pages: num(info.pages) ?? 1, rows: (j.data[1] as unknown[]).filter((r): r is Record<string, unknown> => !!r && typeof r === "object") };
}

/** Headline indicators with their latest value. BPS's description lists no period field; one is kept when present. */
export function parseIndicators(rows: Record<string, unknown>[]): BpsIndicator[] {
  const out: BpsIndicator[] = [];
  for (const r of rows) {
    const title = str(r.title), value = num(r.value);
    if (!title || value === null) continue;
    const period = ["period", "periode", "tahun", "year", "date"].map((k) => str(r[k])).find((x) => x !== "") ?? null;
    out.push({ title, desc: str(r.desc), source: str(r.data_source), value, unit: str(r.unit), period });
  }
  return out;
}

export const parseSubjects = (rows: Record<string, unknown>[]): BpsSubject[] => rows.map((r) => ({ sub_id: num(r.sub_id) ?? 0, title: str(r.title) })).filter((s) => s.sub_id > 0 && s.title);
export const parseVariables = (rows: Record<string, unknown>[], subId = 0): BpsVariable[] => rows.map((r) => ({ var_id: num(r.var_id) ?? 0, title: str(r.title), unit: str(r.unit), subject: str(r.sub_name), sub_id: subId || (num(r.sub_id) ?? 0) })).filter((v) => v.var_id > 0 && v.title);
export const parsePeriods = (rows: Record<string, unknown>[]): BpsPeriod[] => rows.map((r) => ({ th_id: num(r.th_id) ?? 0, label: str(r.th) })).filter((p) => p.th_id > 0 && p.label);

/** The production tables to follow: up to a few per subject, by title. */
export function pickVariables(vars: BpsVariable[]): number[] {
  const perSubject = new Map<number, number>();
  const out: number[] = [];
  for (const v of vars) {
    if (!PRODUCTION.test(v.title)) continue;
    const n = perSubject.get(v.sub_id) ?? 0;
    if (n >= BPS_TABLES_PER_SUBJECT) continue;
    perSubject.set(v.sub_id, n + 1);
    out.push(v.var_id);
  }
  return out;
}

/** One variable's numbers. Each key of `datacontent` is the ids of region, variable, item, period and part of period
 * written one after another; the label lists translate them. Keys that match no combination are left out. */
export function parseData(json: unknown, fetchedAt: string): BpsTable {
  const j = json as Record<string, unknown> | null;
  if (!j || j.status !== "OK" || typeof j.datacontent !== "object" || j.datacontent === null) throw new IntelFetchError("format BPS berubah: isi data tidak ditemukan");
  const list = (k: string) => (Array.isArray(j[k]) ? (j[k] as Record<string, unknown>[]) : []).map((x) => ({ val: str(x?.val), label: str(x?.label) })).filter((x) => x.val !== "");
  const v = (Array.isArray(j.var) ? j.var[0] : null) as Record<string, unknown> | null;
  const varId = str(v?.val);
  if (!v || !varId) throw new IntelFetchError("format BPS berubah: keterangan variabel tidak ditemukan");
  const regions = list("vervar"), periods = list("tahun");
  // a table without items or parts of a period uses a single id 0
  const items = list("turvar").length ? list("turvar") : [{ val: "0", label: "" }];
  const parts = list("turtahun").length ? list("turtahun") : [{ val: "0", label: "" }];
  const content = j.datacontent as Record<string, unknown>;
  const rows: BpsRow[] = [];
  for (const r of regions) for (const it of items) for (const p of periods) for (const part of parts) {
    const value = num(content[`${r.val}${varId}${it.val}${p.val}${part.val}`]);
    if (value !== null) rows.push({ region: r.label, item: it.label === "Tidak ada" ? "" : it.label, period: p.label, part: /^tahun/i.test(part.label) ? "" : part.label, value });
  }
  return { var_id: Number(varId), title: str(v.label), unit: str(v.unit), subject: str(v.subj), note: str(v.note).slice(0, 300), rows, fetched_at: fetchedAt };
}

// ---------- calls (each needs the key; the address is never logged) ----------

function get(path: string, query: Record<string, string | number> = {}, timeoutMs = 2700): Promise<unknown> {
  const key = bpsKey();
  if (!key) throw new IntelFetchError("kunci BPS belum dipasang");
  const q = new URLSearchParams({ lang: "ind", ...Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)])) });
  return fetchJson(`${BASE}/${path}/key/${key}?${q}`, { fixture: `bps-${path.replace(/[^a-z0-9]+/gi, "-")}`, timeoutMs });
}

/** Every page of a list, up to `maxPages` (each page is one call). */
async function pages(path: string, query: Record<string, string | number>, maxPages: number): Promise<{ rows: Record<string, unknown>[]; complete: boolean }> {
  const rows: Record<string, unknown>[] = [];
  let total = 1;
  for (let page = 1; page <= Math.min(total, maxPages); page++) {
    const p = parseList(await get(path, { ...query, page }));
    rows.push(...p.rows);
    total = p.pages;
    if (p.rows.length === 0) break;
  }
  return { rows, complete: total <= maxPages };
}

const layer = <T>(id: string, data: T, today: string, fetchedAt: string): IntelLayer<T> => ({ id, source_id: "bps", as_of: today, fetched_at: fetchedAt, data });

export async function fetchIndicators(today: string, fetchedAt: string): Promise<IntelLayer<{ items: BpsIndicator[]; complete: boolean }>> {
  const p = await pages(`list/model/indicators/domain/${DOMAIN}`, {}, 3);
  return layer("bps-indicators", { items: parseIndicators(p.rows), complete: p.complete }, today, fetchedAt);
}

export async function fetchSubjects(): Promise<BpsSubject[]> {
  return parseSubjects((await pages(`list/model/subject/domain/${DOMAIN}`, {}, 3)).rows).filter((s) => BPS_SUBJECTS.test(s.title));
}

export async function fetchVariables(subjectId: number): Promise<BpsVariable[]> {
  return parseVariables((await pages(`list/model/var/domain/${DOMAIN}`, { subject: subjectId, area: 1 }, 3)).rows, subjectId);
}

/** The latest periods of a variable (up to five), then its numbers for them. */
export async function fetchTable(varId: number, fetchedAt: string): Promise<BpsTable> {
  const first = parseList(await get(`list/model/th/domain/${DOMAIN}`, { var: varId }));
  const last = first.pages > 1 ? parseList(await get(`list/model/th/domain/${DOMAIN}`, { var: varId, page: first.pages })).rows : [];
  const periods = parsePeriods([...first.rows, ...last]).sort((a, b) => b.label.localeCompare(a.label)).slice(0, 5);
  if (periods.length === 0) throw new IntelFetchError("BPS tidak memberi daftar periode untuk tabel ini");
  return parseData(await get(`list/model/data/domain/${DOMAIN}/var/${varId}/th/${periods.map((p) => p.th_id).join(";")}`), fetchedAt);
}

export const catalogueLayer = (data: BpsCatalogue, today: string, fetchedAt: string) => layer("bps-catalogue", data, today, fetchedAt);
export const tablesLayer = (data: { tables: BpsTable[] }, today: string, fetchedAt: string) => layer("bps-tables", data, today, fetchedAt);

export interface BpsPivot { columns: string[]; rows: Array<{ label: string; values: Array<number | null> }>; hidden: number }

/** A table laid out for reading: periods across, regions and items down. When the table has a national row only that
 * region is shown; otherwise the first `maxRows` rows. */
export function pivot(t: BpsTable, maxRows = 12): BpsPivot {
  const national = t.rows.filter((r) => /^indonesia$/i.test(r.region.trim()));
  const use = national.length ? national : t.rows;
  const col = (r: BpsRow) => (r.part ? `${r.period} ${r.part}` : r.period);
  const columns = [...new Set(use.map(col))].sort();
  // national rows need no region in front; any other row says which region it is
  const label = (r: BpsRow) => [national.length ? "" : r.region, r.item].filter(Boolean).join(" · ") || r.region;
  const byLabel = new Map<string, Array<number | null>>();
  for (const r of use) {
    const row = byLabel.get(label(r)) ?? byLabel.set(label(r), columns.map(() => null)).get(label(r))!;
    row[columns.indexOf(col(r))] = r.value;
  }
  const rows = [...byLabel].map(([l, values]) => ({ label: l, values }));
  return { columns, rows: rows.slice(0, maxRows), hidden: Math.max(0, rows.length - maxRows) };
}
