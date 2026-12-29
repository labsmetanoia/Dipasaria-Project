// One way out to the sources: a time limit on every call, a shape check by the caller, and a fixture mode for tests
// (INTEL_FIXTURES_DIR: read <dir>/<fixture>.json instead of calling the network).
import { readFile } from "node:fs/promises";
import path from "node:path";

export class IntelFetchError extends Error {}

export async function fetchJson(url: string, opts: { fixture: string; fallback?: string; timeoutMs?: number; init?: RequestInit }): Promise<unknown> {
  const dir = process.env.INTEL_FIXTURES_DIR;
  if (dir) {
    for (const name of [opts.fixture, opts.fallback]) {
      if (!name) continue;
      try { return JSON.parse(await readFile(path.join(dir, `${name}.json`), "utf8")); } catch { /* try the next */ }
    }
    throw new IntelFetchError(`fixture ${opts.fixture} tidak ada`);
  }
  let res: Response;
  try {
    res = await fetch(url, { ...opts.init, signal: AbortSignal.timeout(opts.timeoutMs ?? 6500), cache: "no-store" });
  } catch (e) {
    throw new IntelFetchError(e instanceof Error && e.name === "TimeoutError" ? "sumber tidak menjawab tepat waktu" : "sumber tidak dapat dihubungi");
  }
  if (!res.ok) throw new IntelFetchError(`sumber menjawab HTTP ${res.status}`);
  const text = await res.text();
  if (/Akses Ditolak|requested URL was rejected/i.test(text)) throw new IntelFetchError("sumber menolak akses otomatis");
  try { return JSON.parse(text); } catch { throw new IntelFetchError("jawaban sumber bukan JSON (format situs mungkin berubah)"); }
}

/** "40,300" or "40.300" → 40300; null when it is not a whole positive amount. */
export function rupiahNumber(s: unknown): number | null {
  if (typeof s === "number") return Number.isFinite(s) && s > 0 ? s : null;
  if (typeof s !== "string") return null;
  const digits = s.replace(/[.,\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return n > 0 ? n : null;
}
