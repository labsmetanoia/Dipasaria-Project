// UN Comtrade: Indonesia's yearly exports and imports by HS code, with the world as partner. The public preview
// endpoint needs no key but allows one year per call and only a handful of calls before a ~20-minute pause (measured
// 23 December 2026), so with COMTRADE_API_KEY (free at comtradeplus.un.org) the keyed endpoint is used instead.
import type { IntelTradeRow } from "@/lib/types";
import { fetchJson, IntelFetchError } from "./http";

export const COMTRADE_PAGE = "https://comtradeplus.un.org/";
/** HS codes followed, with the label shown in the back-office. */
export const HS_CODES: Array<{ hs: string; label: string }> = [
  { hs: "03", label: "Ikan, krustasea, dan moluska (seluruhnya)" },
  { hs: "0302", label: "Ikan segar atau dingin" },
  { hs: "0303", label: "Ikan beku" },
  { hs: "0304", label: "Fillet dan daging ikan" },
  { hs: "0306", label: "Krustasea (udang, kepiting, lobster)" },
  { hs: "0307", label: "Moluska (cumi, gurita, kerang)" },
  { hs: "0207", label: "Daging unggas" },
  { hs: "0407", label: "Telur unggas" },
];

export function parseTrade(json: unknown, fetchedAt: string): IntelTradeRow[] {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) throw new IntelFetchError("format UN Comtrade berubah: daftar data tidak ditemukan");
  const known = new Set(HS_CODES.map((c) => c.hs));
  const out: IntelTradeRow[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const period = String(r.period ?? "");
    const flow = r.flowCode === "X" || r.flowCode === "M" ? r.flowCode : null;
    const hs = String(r.cmdCode ?? "");
    const value = typeof r.primaryValue === "number" ? r.primaryValue : null;
    if (!/^\d{4}$/.test(period) || !flow || !known.has(hs) || value === null || value < 0 || r.reporterCode !== 360) continue;
    const kg = typeof r.netWgt === "number" && r.netWgt > 0 ? Math.round(r.netWgt) : null;
    const partnerCode = typeof r.partnerCode === "number" ? r.partnerCode : 0;
    out.push({ period, flow, hs, partner_code: partnerCode, partner: partnerCode === 0 ? "Dunia" : String(r.partnerDesc ?? partnerCode), value_usd: Math.round(value), net_kg: kg, fetched_at: fetchedAt });
  }
  return out;
}

/** One year for all followed codes. The endpoint allows one call a second, so a 429 is tried once more after a pause. */
export async function fetchTrade(year: string) {
  try { return await fetchTradeOnce(year); } catch (e) {
    if (!(e instanceof IntelFetchError) || !e.message.includes("429")) throw e;
    await new Promise((r) => setTimeout(r, 1500));
    return fetchTradeOnce(year);
  }
}

function fetchTradeOnce(year: string) {
  const q = new URLSearchParams({ reporterCode: "360", cmdCode: HS_CODES.map((c) => c.hs).join(","), flowCode: "X,M", period: year, partnerCode: "0", partner2Code: "0", customsCode: "C00", motCode: "0" });
  const key = process.env.COMTRADE_API_KEY;
  const url = key ? `https://comtradeapi.un.org/data/v1/get/C/A/HS?${q}` : `https://comtradeapi.un.org/public/v1/preview/C/A/HS?${q}`;
  return fetchJson(url, { fixture: `comtrade-${year}`, fallback: "comtrade", timeoutMs: 3200, init: key ? { headers: { "Ocp-Apim-Subscription-Key": key } } : undefined });
}
