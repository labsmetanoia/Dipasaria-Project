// Spec cards: how one restaurant wants one size prepared and packed, agreed with its chef. One card per restaurant
// and size. The card is shown wherever the order is handled (order page, packing sheet, the cleaning partner's
// sheet) and to the restaurant itself, and its preparation is pre-selected when the restaurant orders that size.
import type { AccountSpec, AccountSpecInput, Product } from "./types";

/** Validation of a card from the back-office (null = fine). `product` = the product that has the size. */
export function specError(s: AccountSpecInput, product: Product | undefined): string | null {
  if (!s.account_id) return "Restoran tidak dikenal.";
  if (!product || !product.variants.some((v) => v.id === s.variant_id)) return "Pilih produk dan ukurannya.";
  if (s.prep_option_id && !product.prep_options.some((o) => o.id === s.prep_option_id)) return "Cara penyiapan tidak tersedia untuk produk ini.";
  if (s.portion_g !== null && (!Number.isInteger(s.portion_g) || s.portion_g < 20 || s.portion_g > 5000)) return "Berat porsi 20–5.000 gram.";
  if (s.packing.length > 120) return "Kemasan maksimal 120 karakter.";
  if (s.note.length > 300) return "Catatan maksimal 300 karakter.";
  if (!s.prep_option_id && s.portion_g === null && !s.packing.trim() && !s.note.trim()) return "Isi setidaknya satu: cara penyiapan, berat porsi, kemasan atau catatan.";
  return null;
}

/** Cleans what the form sent: trimmed text, whole grams, empty values as null. */
export function cleanSpec(raw: Partial<Record<keyof AccountSpecInput, unknown>>): AccountSpecInput {
  const g = raw.portion_g === null || raw.portion_g === undefined || String(raw.portion_g).trim() === "" ? null : Math.round(Number(raw.portion_g));
  return {
    account_id: String(raw.account_id ?? ""),
    variant_id: String(raw.variant_id ?? ""),
    prep_option_id: raw.prep_option_id ? String(raw.prep_option_id) : null,
    portion_g: g === null || Number.isNaN(g) ? null : g,
    packing: String(raw.packing ?? "").trim(),
    note: String(raw.note ?? "").trim(),
  };
}

/** One line for the order page and the packing sheets: "Fillet porsi · porsi 150 g · vakum per 1 kg · tanpa kulit". */
export function specLine(s: Pick<AccountSpec, "prep_option_id" | "portion_g" | "packing" | "note">, product: { prep_options: Array<{ id: string; label: string }> } | undefined): string {
  const prep = s.prep_option_id ? product?.prep_options.find((o) => o.id === s.prep_option_id)?.label : null;
  return [prep, s.portion_g ? `porsi ${s.portion_g.toLocaleString("id-ID")} g` : null, s.packing.trim() || null, s.note.trim() || null].filter(Boolean).join(" · ");
}

/** Cards keyed by restaurant and size, for looking up an order line. */
export function specIndex(specs: AccountSpec[]): Map<string, AccountSpec> {
  return new Map(specs.map((s) => [`${s.account_id}|${s.variant_id}`, s]));
}

/** The card's line per restaurant and size ("account|variant" → line), for showing next to order lines. */
export function specLines(specs: AccountSpec[], products: Array<{ variants: Array<{ id: string }>; prep_options: Array<{ id: string; label: string }> }>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of specs) {
    const line = specLine(s, products.find((p) => p.variants.some((v) => v.id === s.variant_id)));
    if (line) out[`${s.account_id}|${s.variant_id}`] = line;
  }
  return out;
}
