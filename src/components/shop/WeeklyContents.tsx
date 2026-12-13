// "Isi minggu ini" of a trader's-pick box: what the owner chose at this week's auction. Server component.
import type { Product } from "@/lib/types";
import { formatDate, nowJakarta } from "@/lib/format";
import { contentsCurrent } from "@/lib/curated";

/** The contents text in the visitor's language; empty when the owner has not set this week's contents yet. */
export function contentsOf(p: Pick<Product, "weekly_contents" | "weekly_contents_en">, en: boolean): string {
  return ((en && p.weekly_contents_en) || p.weekly_contents || "").trim();
}

export function WeeklyContents({ product, en }: { product: Product; en: boolean }) {
  if (!product.curated) return null;
  const text = contentsOf(product, en);
  const current = Boolean(text) && contentsCurrent(product);
  const at = product.weekly_contents_at ? nowJakarta(new Date(product.weekly_contents_at)).date : null;
  return (
    <div className="mt-5 border-l-4 border-coral-500 bg-sand-100 px-4 py-3 font-sans text-[14px]">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-gold-ink">{en ? "This week's contents" : "Isi minggu ini"}{at ? ` · ${formatDate(at, "short", en ? "en" : "id")}` : ""}</p>
      {current ? <p className="mt-1 whitespace-pre-line">{text}</p> : <p className="mt-1 text-mute">{en ? "This week's contents are not written yet. The box can be ordered again once we list them here after the auction." : "Isi minggu ini belum kami cantumkan. Kotak ini dapat dipesan lagi setelah kami mencantumkan isinya di sini, selepas lelang."}</p>}
    </div>
  );
}
