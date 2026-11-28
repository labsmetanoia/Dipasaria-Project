// The cleaning partner's preparation sheet for one delivery date, opened from a signed link (no login).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRepo } from "@/lib/data";
import { verifyPrepToken } from "@/lib/prepLink";
import { formatDate } from "@/lib/format";
import { STORAGE_LABEL, UNIT_LABEL } from "@/lib/config";
import { Logo } from "@/components/Logo";
import { PrintButton } from "@/components/admin/PrintButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lembar persiapan", robots: { index: false, follow: false } };

export default async function PrepSheet({ params }: { params: Promise<{ token: string }> }) {
  const date = verifyPrepToken((await params).token);
  if (!date) notFound();
  const lines = await (await getRepo()).buyingList(date);
  const withPrep = lines.filter((l) => l.prep_notes.length > 0);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 text-sm" data-prep-sheet>
      <div className="flex items-start justify-between gap-3">
        <div><Logo size="sm" /><h1 className="mt-3 text-2xl text-ocean-900">Lembar persiapan · {formatDate(date, "weekday")}</h1><p className="text-xs text-mute">Untuk mitra pembersih. Berisi produk, jumlah dan catatan penyiapan dari pesanan, tanpa data pelanggan.</p></div>
        <PrintButton />
      </div>
      {withPrep.length === 0 ? <p className="mt-6 bg-sand-50 px-3 py-3">Belum ada catatan penyiapan untuk tanggal ini.</p> : (
        <table className="mt-5 w-full">
          <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-2 pr-2">Produk</th><th className="py-2 pr-2">Jumlah</th><th className="py-2">Penyiapan</th></tr></thead>
          <tbody>
            {withPrep.map((l) => (
              <tr key={`${l.product_id}-${l.variant_label}`} className="border-b border-line/60 align-top">
                <td className="py-2 pr-2"><b>{l.product_name}</b> <span className="text-mute">{l.variant_label}</span><span className="block text-[11px] text-mute">{STORAGE_LABEL[l.storage_class]}</span></td>
                <td className="whitespace-nowrap py-2 pr-2">{String(l.qty).replace(".", ",")} {UNIT_LABEL[l.unit] ?? l.unit}<span className="block text-[11px] text-mute">{l.order_count} pesanan</span></td>
                <td className="py-2"><ul className="space-y-0.5">{l.prep_notes.map((n, i) => <li key={i}>✂ {n}</li>)}</ul></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-6 text-xs text-mute">Tautan ini berlaku sampai akhir hari sesudah tanggal kirim.</p>
    </main>
  );
}
