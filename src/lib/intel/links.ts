// Which outside commodity matches which product. A saved link is the owner's choice; without one, a suggestion is
// made only where the match is unambiguous (same Latin name or genus at PIPP; kembung at SP2KP; fresh or whole
// broiler and "ayam negeri" eggs at PIHPS). Frozen cuts, processed food and other egg types get no suggestion.
import type { IntelLink, Product } from "@/lib/types";
import { PIHPS_COMMODITIES } from "./pihps";
import { SP2KP_VARIANTS } from "./sp2kp";

export interface PippSpecies { key: string; name: string; latin: string | null }

const norm = (s: string) => s.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, "").replace(/\bspp?\.?$/, "spp").replace(/\s+/g, " ").trim();

export function suggestLinks(p: Pick<Product, "id" | "name" | "slug" | "category_id" | "scientific_name">, species: PippSpecies[]): IntelLink[] {
  const out: IntelLink[] = [];
  const sci = p.scientific_name ? norm(p.scientific_name) : "";
  if (sci) {
    const genus = sci.split(" ")[0];
    // exact species first; otherwise the "Genus spp" line, which PIPP uses for mixed catches
    const exact = species.filter((s) => s.latin && norm(s.latin) === sci);
    const pick = exact.length ? exact : species.filter((s) => s.latin && norm(s.latin) === `${genus} spp`);
    for (const s of pick.slice(0, 2)) out.push({ product_id: p.id, source_id: "pipp", commodity_key: s.key, label: `${s.name} (${s.latin})` });
    if (genus === "rastrelliger") for (const v of SP2KP_VARIANTS) out.push({ product_id: p.id, source_id: "sp2kp", commodity_key: v.key, label: v.name });
  }
  if (p.category_id === "c_ayam" && /segar|utuh/i.test(p.name)) out.push({ product_id: p.id, source_id: "pihps", commodity_key: PIHPS_COMMODITIES[0].key, label: PIHPS_COMMODITIES[0].name });
  if (p.category_id === "c_telur" && /negeri|ras/i.test(p.name)) out.push({ product_id: p.id, source_id: "pihps", commodity_key: PIHPS_COMMODITIES[1].key, label: PIHPS_COMMODITIES[1].name });
  return out;
}

/** Saved links where the owner set them, suggestions elsewhere; `suggested` says which. */
export function effectiveLinks(products: Array<Pick<Product, "id" | "name" | "slug" | "category_id" | "scientific_name">>, saved: IntelLink[], species: PippSpecies[]): Map<string, { links: IntelLink[]; suggested: boolean }> {
  const out = new Map<string, { links: IntelLink[]; suggested: boolean }>();
  for (const p of products) {
    const mine = saved.filter((l) => l.product_id === p.id);
    out.set(p.id, mine.length ? { links: mine, suggested: false } : { links: suggestLinks(p, species), suggested: true });
  }
  return out;
}
