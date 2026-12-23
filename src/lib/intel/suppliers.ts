// Supplier directory helpers: what Dipasaria's own records say about each supplier (purchases in Belanja subuh,
// certificates in Dokumen pemasok), and which names appear there but not yet in the directory. Pure functions.
import type { IntelSupplier, Purchase, SupplierDocument, SupplierKind, SupplierStatus } from "@/lib/types";

export const KIND_LABEL: Record<SupplierKind, string> = { pelabuhan: "Pelabuhan atau TPI", nelayan: "Nelayan atau pengepul", tambak: "Tambak atau pembudidaya", pengolah: "Pengolah (UPI)", ayam: "Ayam (RPH atau peternak)", telur: "Peternak telur", distributor: "Distributor", lainnya: "Lainnya" };
export const STATUS_LABEL: Record<SupplierStatus, string> = { prospect: "Prospek", contacted: "Sudah dihubungi", trial: "Uji coba", active: "Aktif", dropped: "Tidak dipakai" };

const key = (s: string) => s.trim().toLowerCase();

export interface SupplierStats {
  purchases: number;
  kg: number;
  spent: number;
  last: string | null;
  /** average cost per kg per product over the period, cheapest first */
  products: Array<{ product_id: string; kg: number; avg: number }>;
  docs: Array<{ kind: SupplierDocument["kind"]; valid_until: string | null; expired: boolean }>;
}

export function supplierStats(purchases: Purchase[], docs: SupplierDocument[], today: string): Map<string, SupplierStats> {
  const out = new Map<string, SupplierStats>();
  const get = (name: string) => out.get(key(name)) ?? out.set(key(name), { purchases: 0, kg: 0, spent: 0, last: null, products: [], docs: [] }).get(key(name))!;
  const perProduct = new Map<string, Map<string, { kg: number; rp: number }>>();
  for (const p of purchases) {
    if (p.kind !== "purchase" || !p.supplier.trim()) continue;
    const s = get(p.supplier);
    s.purchases++;
    s.spent += p.total_cost;
    if (!s.last || p.delivery_date > s.last) s.last = p.delivery_date;
    if (p.unit === "kg" && p.qty > 0) {
      s.kg += p.qty;
      const m = perProduct.get(key(p.supplier)) ?? perProduct.set(key(p.supplier), new Map()).get(key(p.supplier))!;
      const x = m.get(p.product_id) ?? { kg: 0, rp: 0 };
      x.kg += p.qty; x.rp += p.total_cost;
      m.set(p.product_id, x);
    }
  }
  for (const [k, m] of perProduct) out.get(k)!.products = [...m].map(([product_id, x]) => ({ product_id, kg: x.kg, avg: Math.round(x.rp / x.kg) })).sort((a, b) => b.kg - a.kg);
  for (const d of docs) get(d.supplier).docs.push({ kind: d.kind, valid_until: d.valid_until, expired: Boolean(d.valid_until && d.valid_until < today) });
  return out;
}

/** Supplier names used in purchases or documents that are not in the directory yet, most recent first. */
export function missingSuppliers(directory: Array<Pick<IntelSupplier, "name">>, stats: Map<string, SupplierStats>, names: string[]): Array<{ name: string; last: string | null; purchases: number }> {
  const have = new Set(directory.map((s) => key(s.name)));
  const seen = new Set<string>();
  const out: Array<{ name: string; last: string | null; purchases: number }> = [];
  for (const n of names) {
    const k = key(n);
    if (!k || have.has(k) || seen.has(k)) continue;
    seen.add(k);
    const s = stats.get(k);
    out.push({ name: n.trim(), last: s?.last ?? null, purchases: s?.purchases ?? 0 });
  }
  return out.sort((a, b) => (b.last ?? "").localeCompare(a.last ?? ""));
}

export interface SupplierInput { id?: string; name: string; kind: string; status: string; products?: string; province?: string; regency?: string; address?: string; lat?: number | string | null; lng?: number | string | null; contact_name?: string; phone?: string; website?: string; capacity?: string; certifications?: string; notes?: string; origin?: string }

/** Checks and tidies a supplier form; returns an Indonesian message when something is wrong. */
export function cleanSupplier(i: SupplierInput): { ok: true; data: Omit<IntelSupplier, "id" | "created_at" | "updated_at"> & { id?: string } } | { ok: false; error: string } {
  const t = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  const name = t(i.name, 80);
  if (name.length < 2) return { ok: false, error: "Isi nama pemasok (paling sedikit 2 huruf)." };
  if (!(i.kind in KIND_LABEL)) return { ok: false, error: "Pilih jenis pemasok." };
  if (!(i.status in STATUS_LABEL)) return { ok: false, error: "Pilih status pemasok." };
  const num = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? null : Number(String(v).replace(",", ".")));
  const lat = num(i.lat), lng = num(i.lng);
  if ((lat === null) !== (lng === null)) return { ok: false, error: "Isi lintang dan bujur keduanya, atau kosongkan keduanya." };
  if (lat !== null && lng !== null && (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -15 || lat > 10 || lng < 90 || lng > 145)) return { ok: false, error: "Koordinat harus di wilayah Indonesia: lintang −15 sampai 10, bujur 90 sampai 145." };
  const phone = t(i.phone, 30);
  if (phone && !/^\+?[0-9 ()-]{6,30}$/.test(phone)) return { ok: false, error: "Nomor telepon hanya boleh berisi angka, spasi, tanda + dan -." };
  let website = t(i.website, 200);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(website)) return { ok: false, error: "Alamat situs tidak valid." };
  const origin = i.origin === "belanja" || i.origin === "pipp" ? i.origin : "manual";
  return { ok: true, data: { ...(i.id ? { id: i.id } : {}), name, kind: i.kind as SupplierKind, status: i.status as SupplierStatus, products: t(i.products, 300), province: t(i.province, 60), regency: t(i.regency, 60), address: t(i.address, 300), lat, lng, contact_name: t(i.contact_name, 80), phone, website, capacity: t(i.capacity, 300), certifications: t(i.certifications, 300), notes: t(i.notes, 1000), origin } };
}
