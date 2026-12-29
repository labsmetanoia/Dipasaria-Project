// Supplier directory: current suppliers and prospects. There is no public national list of fish suppliers, processing
// plants or slaughterhouses, so entries come from Dipasaria's own purchases, from fishing ports on the map, and by hand.
import { getRepo } from "@/lib/data";
import { addDays, nowJakarta } from "@/lib/format";
import { missingSuppliers, supplierStats, KIND_LABEL } from "@/lib/intel/suppliers";
import { SuppliersAdmin, type SupplierRow } from "@/components/admin/intel/SuppliersAdmin";
import { UpgradeNotice } from "@/components/admin/intel/UpgradeNotice";

export const dynamic = "force-dynamic";

export default async function IntelSuppliersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const repo = await getRepo();
  const today = nowJakarta().date;
  const suppliers = await repo.listIntelSuppliers().catch(() => null);
  if (!suppliers) return <UpgradeNotice />;
  const [purchases, docs, products] = await Promise.all([repo.listPurchases({ from: addDays(today, -180), to: today }), repo.listSupplierDocuments(), repo.getProducts({ includeInactive: true })]);
  const stats = supplierStats(purchases, docs, today);
  const names = Object.fromEntries(products.map((p) => [p.id, p.name]));
  const rows: SupplierRow[] = suppliers.map((s) => { const st = stats.get(s.name.trim().toLowerCase()); return { ...s, stats: st ? { ...st, productNames: names } : null }; });
  const missing = missingSuppliers(suppliers, stats, [...purchases.filter((p) => p.kind === "purchase").map((p) => p.supplier), ...docs.map((d) => d.supplier)]);
  const q = await searchParams;
  const prefill = q.nama ? { name: q.nama.slice(0, 80), kind: q.jenis && q.jenis in KIND_LABEL ? q.jenis : "pelabuhan", province: (q.provinsi ?? "").slice(0, 60), regency: (q.kab ?? "").slice(0, 60), lat: (q.lat ?? "").slice(0, 12), lng: (q.lng ?? "").slice(0, 12), origin: q.asal === "pipp" ? "pipp" : "manual" } : null;
  return (
    <div className="space-y-3">
      <p className="max-w-3xl text-sm text-mute">Pemasok yang Anda pakai dan calon pemasok, dengan produk, lokasi, kontak, dan catatan. Belum ada daftar nasional pemasok ikan, unit pengolahan, atau RPH yang terbuka untuk umum, jadi direktori ini Anda isi sendiri: dari Belanja subuh, dari pelabuhan di halaman Peta, atau langsung di sini.</p>
      <SuppliersAdmin rows={rows} prefill={prefill} missing={missing} />
    </div>
  );
}
