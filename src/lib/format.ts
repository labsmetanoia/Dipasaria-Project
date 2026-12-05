const TZ = "Asia/Jakarta";

const UNIT_LABEL = {
  id: { kg: "kg", pack: "kemasan", tray: "rak", pcs: "buah", bottle: "botol", crate: "peti", box: "kotak" },
  en: { kg: "kg", pack: "pack", tray: "tray", pcs: "pcs", bottle: "bottle", crate: "crate", box: "box" },
} as const;

/** Unit label for customer-facing text ("tray" → "rak"). */
export function unitLabel(unit: string, locale: "id" | "en" = "id"): string {
  return (UNIT_LABEL[locale] as Record<string, string>)[unit] ?? unit;
}

/** Quantity with decimal comma in Indonesian (1,5) and its unit label: "1,5 kg", "2 rak". */
export function qtyUnit(n: number | null | undefined, unit: string, locale: "id" | "en" = "id"): string {
  if (n === null || n === undefined) return "—";
  return `${n.toLocaleString(locale === "en" ? "en-US" : "id-ID", { maximumFractionDigits: 2 })} ${unitLabel(unit, locale)}`;
}

/** Keeps ranges such as "05.00–08.00" or "40–50" on one line (word joiners around the en dash). */
export function nobreak(text: string): string {
  return text.replace(/(\d)–(\d)/g, "$1\u2060–\u2060$2");
}

/** Rupiah in EYD V style: no space after the symbol (Rp150.000). */
export function rupiah(n: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (opts.compact && Math.abs(n) >= 1_000_000) {
    return `Rp${(n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} juta`;
  }
  return `Rp${Math.round(n).toLocaleString("id-ID")}`;
}

/** Clock time in Indonesian style: "05:00" → "05.00". Data keeps HH:MM. */
export function jam(t: string): string {
  return t.replace(":", ".");
}

/** Time range "05.00–08.00". */
export function jamRange(a: string, b: string): string {
  return `${jam(a)}–${jam(b)}`;
}

export function qty(n: number, unit: string): string {
  const s = Number.isInteger(n) ? String(n) : n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
  return `${s} ${unit}`;
}

/** Current date-time parts in Jakarta time. */
export function nowJakarta(d: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hour = Number(get("hour")) % 24;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour,
    minute: Number(get("minute")),
    second: Number(get("second")),
    minutesOfDay: hour * 60 + Number(get("minute")),
  };
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function parseTime(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

const LOC = { id: "id-ID", en: "en-GB" } as const;
export type Loc = keyof typeof LOC;

export function formatDate(isoDate: string, style: "short" | "long" | "weekday" = "long", locale: Loc = "id"): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  if (style === "weekday") {
    return new Intl.DateTimeFormat(LOC[locale], { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(dt);
  }
  return new Intl.DateTimeFormat(LOC[locale], {
    timeZone: "UTC",
    weekday: style === "long" ? "long" : undefined,
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: style === "long" ? "numeric" : undefined,
  }).format(dt);
}

export function formatDateTime(iso: string, locale: Loc = "id"): string {
  return new Intl.DateTimeFormat(LOC[locale], {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function relativeDayLabel(isoDate: string, today: string, locale: Loc = "id"): string {
  const L = locale === "en" ? { today: "Today", tomorrow: "Tomorrow", dayAfter: "Day after" } : { today: "Hari ini", tomorrow: "Besok", dayAfter: "Lusa" };
  if (isoDate === today) return L.today;
  if (isoDate === addDays(today, 1)) return L.tomorrow;
  if (isoDate === addDays(today, 2)) return L.dayAfter;
  return formatDate(isoDate, "weekday", locale);
}

/** Normalise an Indonesian phone number to 62xxxxxxxxx digits. */
export function normalizePhone(raw: string): string {
  let p = raw.replace(/[^\d+]/g, "");
  if (p.startsWith("+")) p = p.slice(1);
  if (p.startsWith("620")) p = "62" + p.slice(3); // "+62 0812…" is the same number as "0812…" (same rule as normalize_phone in SQL)
  if (p.startsWith("0")) p = "62" + p.slice(1);
  if (p.startsWith("8")) p = "62" + p;
  return p;
}

export function isValidPhone(raw: string): boolean {
  const p = normalizePhone(raw);
  return /^62\d{8,13}$/.test(p);
}

/** The number shipped in the seed (+62 811-0000-0000), or nothing: not a real business number. */
export function isPlaceholderWhatsApp(number: string | null | undefined): boolean {
  const p = normalizePhone(number ?? "");
  return !p || /^628110{6,}$/.test(p) || /^0+$/.test(p) || /^620+$/.test(p);
}

export function waLink(number: string, text: string): string {
  return `https://wa.me/${normalizePhone(number)}?text=${encodeURIComponent(text)}`;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a YYYY-MM-DD date. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** The first delivery day from `date` onwards that is not a closed weekday (at most a week ahead). */
export function firstOpenDay(date: string, closed: number[] = []): string {
  let d = date;
  for (let i = 0; i < 7 && closed.includes(isoWeekday(d)); i++) d = addDays(d, 1);
  return d;
}

/** The active delivery windows one kind of customer can pick, as text ("10.00–13.00 atau 15.00–18.00"), so the copy
 *  on the site follows the slots switched on in the back-office instead of promising windows that are off. */
export function slotWindows(slots: Array<{ start_time: string; end_time: string; segment: string; is_active: boolean; sort: number }>, segment: "retail" | "business", locale: "id" | "en" = "id"): string {
  const fmt = (t: string) => (locale === "id" ? t.slice(0, 5).replace(":", ".") : t.slice(0, 5));
  const list = slots.filter((s) => s.is_active && (s.segment === "all" || s.segment === segment)).sort((a, b) => a.sort - b.sort).map((s) => `${fmt(s.start_time)}–${fmt(s.end_time)}`);
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} ${locale === "id" ? "atau" : "or"} ${list[list.length - 1]}`;
}
