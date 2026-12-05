// Product search, shared by the search page (in the browser) and the rules test. Word by word: every word of the query
// must match the product somewhere (so "salmon fillet" finds "Fillet Salmon Beku"), whole words and word starts count
// most, the product's names and aliases count more than its description, and a small typo in a longer word is forgiven
// ("kakaap", "salomn"). No index and no server round trip: the catalogue is small and already on the page.
import type { Product } from "./types";

/** Lowercase, accents removed, everything that is not a letter or digit becomes a space. */
export function normalize(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const STOP = new Set(["dan", "and", "the", "yang", "untuk", "for", "per", "di", "ke", "of"]);

export function queryWords(q: string): string[] {
  return [...new Set(normalize(q).split(" ").filter((w) => w.length >= 2 && !STOP.has(w)))].slice(0, 8);
}

/** Edit distance where swapping two neighbouring letters counts as one mistake ("udnag" → "udang"), stopping early
 *  once every path is already over `max`. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      cur[j] = d;
      best = Math.min(best, d);
    }
    if (best > max) return false;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** How well one query word matches a field's words: 1 whole word, 0.9 word start, 0.6 inside a word, 0.5 small typo. */
function wordMatch(word: string, fieldWords: string[], fieldText: string): number {
  let best = 0;
  for (const w of fieldWords) {
    if (w === word) return 1;
    if (w.startsWith(word)) best = Math.max(best, 0.9);
    else if (word.length >= 4) {
      const max = word.length >= 7 ? 2 : 1;
      if (within(word, w, max) || (w.length > word.length && within(word, w.slice(0, word.length), max))) best = Math.max(best, 0.5);
    }
  }
  if (best < 0.6 && word.length >= 3 && fieldText.includes(word)) best = Math.max(best, 0.6);
  return best;
}

type Field = { weight: number; text: string; words: string[] };

function fields(p: Product): Field[] {
  const f = (weight: number, ...parts: Array<string | null | undefined>): Field => {
    const text = normalize(parts.filter(Boolean).join(" "));
    return { weight, text, words: text ? text.split(" ") : [] };
  };
  return [
    f(5, p.name),
    f(4, p.name_en, ...(p.aliases ?? [])),
    f(3, p.scientific_name),
    f(1.5, ...p.variants.map((v) => `${v.label} ${v.label_en ?? ""}`), ...p.prep_options.map((o) => `${o.label} ${o.label_en ?? ""}`)),
    f(1, p.description, p.description_en),
  ];
}

/** Products matching every word of the query, best first (name matches before description matches). */
export function searchProducts<T extends Product>(products: T[], q: string): T[] {
  const words = queryWords(q);
  if (!words.length) return [];
  const scored: Array<{ p: T; score: number }> = [];
  for (const p of products) {
    const fs = fields(p);
    let score = 0;
    let all = true;
    for (const w of words) {
      let best = 0;
      for (const f of fs) best = Math.max(best, wordMatch(w, f.words, f.text) * f.weight);
      if (best === 0) { all = false; break; }
      score += best;
    }
    if (all) scored.push({ p, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name)).map((x) => x.p);
}
