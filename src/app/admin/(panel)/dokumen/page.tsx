// Supplier documents (halal and NKV certificates): kept with their validity, linked from invoices to the lots
// bought from that supplier, and flagged in the morning brief 30 days before they expire.
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { SupplierDocs } from "@/components/admin/SupplierDocs";
import { addDays, nowJakarta } from "@/lib/format";
import { docHref } from "@/lib/docLink";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  await requireAdmin("packing");
  const repo = await getRepo();
  const today = nowJakarta().date;
  const [docs, buys] = await Promise.all([repo.listSupplierDocuments(), repo.listPurchases({ from: addDays(today, -60), to: today })]);
  const suppliers = [...new Set([...buys.map((p) => p.supplier.trim()), ...docs.map((d) => d.supplier)].filter(Boolean))].sort();
  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Mutu</p>
        <h1 className="text-2xl text-ocean-900">Dokumen pemasok</h1>
        <p className="max-w-3xl text-sm text-mute">Sertifikat halal, NKV, dan dokumen lain dari pemasok, beserta masa berlakunya. Faktur memuat tautan ke dokumen pemasok untuk lot yang dikirim, dan restoran dapat membukanya tanpa masuk ke akun. Ringkasan pagi mengingatkan 30 hari sebelum dokumen kedaluwarsa.</p>
      </div>
      <SupplierDocs docs={docs.map((d) => ({ ...d, href: docHref(d.id) }))} suppliers={suppliers} today={today} />
    </div>
  );
}
