// Corporate gift batches: a company sends the same gift to many recipients. This file reads the recipient list
// (pasted from Excel or Google Sheets, or a CSV file), checks each row, and spreads the deliveries over the days and
// time slots that still have room. No secrets and no database here: shared by the server and the pages.
import type { DeliveryArea } from "./types";
import { normalizePhone } from "./format";

export const MAX_RECIPIENTS = 300;
export const DEFAULT_PER_DAY = 40;

export interface Recipient {
  /** row number in the sheet (1 = first recipient, after the header) */
  row: number;
  name: string;
  phone: string;
  address: string;
  area_id: string | null;
  area_name: string;
  card: string;
  /** a delivery day asked for in the sheet (YYYY-MM-DD), if any */
  date: string | null;
  note: string;
  errors: string[];
  warnings: string[];
}

export interface Scheduled extends Recipient {
  delivery_date: string | null;
  slot_id: string | null;
}

const COLS: Record<keyof Pick<Recipient, "name" | "phone" | "address" | "card" | "date" | "note"> | "area", RegExp> = {
  name: /^(nama|name|penerima|recipient)/i,
  phone: /^(telepon|telp|tel|hp|no\.? ?hp|nomor|phone|wa|whatsapp|no\.? ?wa)/i,
  address: /^(alamat|address)/i,
  area: /^(wilayah|area|kota|region|daerah)/i,
  card: /^(kartu|pesan|ucapan|card|message|greeting)/i,
  date: /^(tanggal|tgl|date|hari)/i,
  note: /^(catatan|note|keterangan|patokan)/i,
};

/** Split one CSV/TSV line, honouring double quotes ("a, b" and "" inside quotes). */
function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"' && cur.trim() === "") { q = true; cur = ""; }
    else if (c === sep) { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Rows joined across quoted line breaks (a card message may span lines in a spreadsheet cell). */
function logicalLines(text: string): string[] {
  const lines: string[] = [];
  let buf = "";
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    buf = buf ? `${buf}\n${raw}` : raw;
    if (((buf.match(/"/g) ?? []).length % 2) === 0) { lines.push(buf); buf = ""; }
  }
  if (buf) lines.push(buf);
  return lines.filter((l) => l.trim() !== "");
}

/**
 * The sheet as rows of cells. Tab-separated when pasted from Excel or Google Sheets, otherwise comma or semicolon (the
 * Indonesian Excel CSV export uses semicolons). The header row is recognised by its names in Indonesian or English; without
 * one, the columns are read as: nama, telepon, alamat, wilayah, kartu.
 */
export function parseSheet(text: string): { columns: Record<string, number>; rows: string[][]; headerFound: boolean } {
  const lines = logicalLines(text);
  if (!lines.length) return { columns: {}, rows: [], headerFound: false };
  const first = lines[0];
  const sep = first.includes("\t") ? "\t" : (first.match(/;/g) ?? []).length > (first.match(/,/g) ?? []).length ? ";" : ",";
  const cells = lines.map((l) => splitLine(l, sep));
  const columns: Record<string, number> = {};
  cells[0].forEach((h, i) => {
    for (const [key, re] of Object.entries(COLS)) if (!(key in columns) && re.test(h.trim())) { columns[key] = i; break; }
  });
  const headerFound = "name" in columns && ("phone" in columns || "address" in columns);
  if (!headerFound) {
    ["name", "phone", "address", "area", "card"].forEach((k, i) => { columns[k] = i; });
    return { columns, rows: cells, headerFound: false };
  }
  return { columns, rows: cells.slice(1), headerFound: true };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The delivery area a sheet's "wilayah" names (or, when empty, the address): exact name or id first, then the one area
 * whose name contains it ("Kelapa Gading" → "Jakarta Utara (Kelapa Gading, …)") or whose main name it contains
 * ("Jakarta Selatan, Kebayoran" → "Jakarta Selatan"). Ambiguous or unknown: null, so the row is flagged.
 */
export function matchArea(text: string, address: string, areas: DeliveryArea[]): DeliveryArea | null {
  const active = areas.filter((a) => a.is_active);
  const head = (a: DeliveryArea) => norm(a.name.split("(")[0]);
  const one = (list: DeliveryArea[]) => (list.length === 1 ? list[0] : null);
  const t = norm(text);
  if (t) {
    const exact = active.find((a) => norm(a.name) === t || head(a) === t || a.id === text.trim());
    return exact ?? one(active.filter((a) => norm(a.name).includes(t))) ?? one(active.filter((a) => head(a) && t.includes(head(a))));
  }
  return one(active.filter((a) => head(a) && norm(address).includes(head(a))));
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** 25/03/2027, 25-3-2027 or 2027-03-25. */
export function parseDay(s: string): string | null {
  const t = s.trim();
  if (!t) return null;
  if (ISO.test(t)) return t;
  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** Each row checked: a name, a valid WhatsApp number, an address of at least 8 characters, a delivery area we serve. */
export function checkRecipients(sheet: ReturnType<typeof parseSheet>, areas: DeliveryArea[], defaultCard = ""): Recipient[] {
  const at = (r: string[], k: string) => (k in sheet.columns ? String(r[sheet.columns[k]] ?? "").trim() : "");
  const seen = new Map<string, number>();
  return sheet.rows.slice(0, MAX_RECIPIENTS + 1).map((r, i) => {
    const errors: string[] = [], warnings: string[] = [];
    const name = at(r, "name").slice(0, 80);
    const phone = normalizePhone(at(r, "phone"));
    const address = at(r, "address");
    const area = matchArea(at(r, "area"), address, areas);
    const card = (at(r, "card") || defaultCard).slice(0, 300);
    const rawDate = at(r, "date");
    const date = parseDay(rawDate);
    if (name.length < 2) errors.push("Nama penerima belum diisi.");
    if (!/^62\d{8,13}$/.test(phone)) errors.push("Nomor WhatsApp tidak valid.");
    if (address.length < 8) errors.push("Alamat terlalu pendek.");
    if (address.length > 400) errors.push("Alamat maksimal 400 karakter.");
    if (!area) errors.push(at(r, "area") ? `Wilayah “${at(r, "area")}” belum kami layani atau tidak dikenali.` : "Wilayah belum diisi.");
    if (rawDate && !date) errors.push("Tanggal tidak terbaca. Tulis seperti 25/03/2027.");
    if (at(r, "card").length > 300) warnings.push("Pesan kartu dipotong menjadi 300 karakter.");
    const key = `${phone}|${norm(address)}`;
    if (seen.has(key)) warnings.push(`Sama dengan baris ${seen.get(key)}. Penerima ini akan mendapat dua hadiah.`);
    else seen.set(key, i + 1);
    return { row: i + 1, name, phone, address: address.slice(0, 400), area_id: area?.id ?? null, area_name: area?.name ?? "", card, date, note: at(r, "note").slice(0, 200), errors, warnings };
  });
}

/**
 * Spread the recipients over the delivery days and time slots: a day asked for in the sheet first, then the earliest
 * days, at most `perDay` gifts a day (the packing limit) and never past a slot's remaining room.
 * `room` is the free capacity per "date|slot_id" (slot capacity minus the orders already booked).
 */
export function schedule(recipients: Recipient[], days: string[], slots: Array<{ id: string }>, room: Record<string, number>, perDay: number): Scheduled[] {
  const free = { ...room };
  const perDayUsed: Record<string, number> = {};
  const take = (d: string): string | null => {
    if ((perDayUsed[d] ?? 0) >= perDay) return null;
    const s = slots.find((x) => (free[`${d}|${x.id}`] ?? 0) > 0);
    if (!s) return null;
    free[`${d}|${s.id}`] -= 1;
    perDayUsed[d] = (perDayUsed[d] ?? 0) + 1;
    return s.id;
  };
  const out: Scheduled[] = recipients.map((r) => ({ ...r, delivery_date: null, slot_id: null }));
  // rows that ask for a day go first, so the flexible ones fill around them
  for (const r of out.filter((x) => x.date && !x.errors.length)) {
    if (!days.includes(r.date!)) { r.errors.push(`Tanggal ${r.date} tidak bisa dipilih untuk hadiah ini.`); continue; }
    const s = take(r.date!);
    if (!s) { r.errors.push(`Tanggal ${r.date} sudah penuh.`); continue; }
    r.delivery_date = r.date; r.slot_id = s;
  }
  for (const r of out.filter((x) => !x.date && !x.errors.length)) {
    for (const d of days) { const s = take(d); if (s) { r.delivery_date = d; r.slot_id = s; break; } }
    if (!r.delivery_date) r.errors.push("Tidak ada jadwal kirim yang tersisa. Tambah hari kirim atau naikkan batas per hari.");
  }
  return out;
}

/** A sample sheet to download (semicolons, so it opens in columns in Indonesian Excel). */
export const SAMPLE_SHEET = [
  "nama;telepon;alamat;wilayah;kartu;tanggal;catatan",
  "Ibu Ratna Dewi;0812 3456 7890;Jl. Kemang Raya No. 12, RT 3/RW 4;Jakarta Selatan;Selamat Hari Raya, mohon maaf lahir dan batin.;;Rumah pagar hitam",
  "Bapak Hendra;0813 9876 5432;Apartemen Sudirman Park Tower B 1203;Jakarta Pusat;;;Titip di lobi",
].join("\n");
