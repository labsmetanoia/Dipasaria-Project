// Lot records: which lot an order line came from, which supplier documents cover it, and which documents are about
// to expire. Lot codes are assigned by the database (assign_lot_code); the demo adapter uses lotCode below.
import type { Order, OrderItem, Purchase, SupplierDocument } from "./types";
import { addDays } from "./format";

/** L-261128-07: the delivery date and the purchase's number that day. */
export function lotCode(deliveryDate: string, n: number): string {
  return `L-${deliveryDate.slice(2, 4)}${deliveryDate.slice(5, 7)}${deliveryDate.slice(8, 10)}-${String(n).padStart(2, "0")}`;
}

/** Purchases (with a lot code) of a product in a unit for a delivery date. */
export function lotsFor(purchases: Purchase[], productId: string, unit: string, date: string): Purchase[] {
  return purchases.filter((p) => p.kind === "purchase" && p.lot_code && p.product_id === productId && p.unit === unit && p.delivery_date === date);
}

export interface ItemLot { code: string | null; lot: Purchase | null; choices: Purchase[]; ambiguous: boolean }

/** The line's lot: the one chosen at packing, else the only lot of its product that day; several lots = a choice to make. */
export function itemLot(item: Pick<OrderItem, "product_id" | "unit" | "lot_code">, deliveryDate: string, purchases: Purchase[]): ItemLot {
  const choices = lotsFor(purchases, item.product_id, item.unit, deliveryDate);
  if (item.lot_code) return { code: item.lot_code, lot: purchases.find((p) => p.lot_code === item.lot_code) ?? null, choices, ambiguous: false };
  if (choices.length === 1) return { code: choices[0].lot_code!, lot: choices[0], choices, ambiguous: false };
  return { code: null, lot: null, choices, ambiguous: choices.length > 1 };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Documents of a lot's supplier that are valid on the delivery date (no end date = valid). */
export function docsForSupplier(docs: SupplierDocument[], supplier: string, date: string): SupplierDocument[] {
  if (!supplier.trim()) return [];
  return docs.filter((d) => same(d.supplier, supplier) && (d.valid_until === null || d.valid_until >= date));
}

/** Documents that have expired, or expire within `days` days. */
export function expiringDocs(docs: SupplierDocument[], today: string, days = 30): Array<SupplierDocument & { expired: boolean }> {
  const limit = addDays(today, days);
  return docs.filter((d) => d.valid_until !== null && d.valid_until <= limit).map((d) => ({ ...d, expired: d.valid_until! < today }))
    .sort((a, b) => (a.valid_until ?? "").localeCompare(b.valid_until ?? ""));
}

export const DOC_KIND_LABEL: Record<SupplierDocument["kind"], string> = { halal: "Sertifikat halal", nkv: "Nomor Kontrol Veteriner (NKV)", other: "Dokumen" };

/** The order lines' lots and the documents that cover them, for an invoice or a delivery record. */
export function orderTrace(order: Pick<Order, "delivery_date" | "items">, purchases: Purchase[], docs: SupplierDocument[]) {
  const lines: Record<string, string | null> = {};
  const docIds = new Set<string>();
  const out: SupplierDocument[] = [];
  for (const i of order.items) {
    const l = itemLot(i, order.delivery_date, purchases);
    lines[i.id] = l.code;
    if (l.lot) for (const d of docsForSupplier(docs, l.lot.supplier, order.delivery_date)) if (!docIds.has(d.id)) { docIds.add(d.id); out.push(d); }
  }
  return { lines, docs: out };
}

/** Accepted uploads, recognised from their first bytes (not from the name or the browser's claim). */
export function sniffMime(bytes: Uint8Array): SupplierDocument["mime"] | null {
  const b = (i: number) => bytes[i];
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return "application/pdf";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "image/png";
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return "image/webp";
  return null;
}

/** Bytes from a data URL (photos from shrinkImage, documents read in the browser); null when malformed. */
export function fromDataUrl(dataUrl: string, maxBytes: number): Uint8Array | null {
  const m = /^data:[a-z/+.-]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ""));
  if (!m || m[1].length > Math.ceil((maxBytes * 4) / 3) + 4) return null;
  return new Uint8Array(Buffer.from(m[1], "base64"));
}
