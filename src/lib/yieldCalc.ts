// Chef's yield and portion-cost arithmetic. A restaurant buys fish by the kilo but sells it by the plate: what counts is
// the cost of the meat that reaches the plate. Yields come from the shop's own preparation notes ("Hasil daging ±45%"),
// never invented here; the chef can change them to their own kitchen's figure.

/** The meat yield written in a preparation note, in percent ("Hasil daging ±45%", "Yield ±40%"), or null. */
export function yieldFromNote(...notes: Array<string | null | undefined>): number | null {
  for (const n of notes) {
    const m = String(n ?? "").match(/(?:hasil|yield|rendemen)[^%\d]*?±?\s*(\d{1,3})(?:[.,]\d+)?\s*%/i);
    if (m) { const v = Number(m[1]); if (v >= 5 && v <= 100) return v; }
  }
  return null;
}

export interface PortionInput {
  /** price of one kilo as bought, preparation included */
  pricePerKg: number;
  /** share of that kilo that ends up on the plate, in percent (5–100) */
  yieldPct: number;
  /** grams of meat per portion */
  portionG: number;
}

export interface PortionCost { perUsableKg: number; perPortion: number; portionsPerKg: number }

export function inputError(i: PortionInput): string | null {
  if (!(i.pricePerKg > 0)) return "Pilih produk.";
  if (!(i.yieldPct >= 5 && i.yieldPct <= 100)) return "Rendemen 5–100%.";
  if (!(i.portionG >= 10 && i.portionG <= 2000)) return "Berat porsi 10–2.000 gram.";
  return null;
}

/** Cost per kilo that reaches the plate, per portion, and portions per kilo bought (rupiah rounded). */
export function portionCost(i: PortionInput): PortionCost {
  const y = i.yieldPct / 100;
  const perUsableKg = i.pricePerKg / y;
  return {
    perUsableKg: Math.round(perUsableKg),
    perPortion: Math.round((perUsableKg * i.portionG) / 1000),
    portionsPerKg: Math.floor(((1000 * y) / i.portionG) * 10) / 10,
  };
}

/** Kilos to buy for a number of portions, rounded up to 0.5 kg (how fish is ordered). */
export function kgForPortions(portions: number, i: Pick<PortionInput, "yieldPct" | "portionG">): number {
  if (!(portions > 0)) return 0;
  const kg = (portions * i.portionG) / 1000 / (i.yieldPct / 100);
  return Math.ceil(kg * 2) / 2;
}
