// The cleaning partner's preparation sheet for one delivery date, opened from a signed link (no login).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRepo } from "@/lib/data";
import { specLines } from "@/lib/specs";
import { verifyPrepToken } from "@/lib/prepLink";
import { formatDate } from "@/lib/format";
import { STORAGE_LABEL, UNIT_LABEL } from "@/lib/config";
import { Logo } from "@/components/Logo";
import { PrintButton } from "@/components/admin/PrintButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lembar penyiapan", robots: { index: false, follow: false } };

export default async function PrepSheet({ params }: { params: Promise<{ token: string }> }) {
  const date = verifyPrepToken((await params).token);
  if (!date) notFound();
  // built from the orders, not the buying list's notes (those carry customer names): order codes only
  const repo = await getRepo();
  const orders = (await repo.listOrders({ date })).filter((o) => o.status !== "cancelled");
  // restaurants' spec cards (cut, portion weight, packing) travel with their lines
  const specs = specLines(await repo.listAccountSpecs(), await repo.getProducts({ includeInactive: true }));
  const rows = new Map<string, { name: string; label: string; storage: string; unit: string; qty: number; notes: string[] }>();
  for (const o of orders) for (const i of o.items) {
    const spec = o.account_id ? specs[`${o.account_id}|${i.variant_id}`] : undefined;
    if (!i.prep_label && !spec) continue;
    const k = `${i.product_id}|${i.variant_label}`;
    const r = rows.get(k) ?? { name: i.product_name, label: i.variant_label, storage: i.storage_class, unit: i.unit, qty: 0, notes: [] };
    r.qty += i.qty_ordered;
    r.notes.push(`${o.code}: ${i.prep_label ?? "Utuh"}, ${String(i.qty_ordered).replace(".", ",")} ${UNIT_LABEL[i.unit] ?? i.unit}${spec ? ` · spesifikasi: ${spec}` : ""}`);
    rows.set(k, r);
  }
  const withPrep = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 text-sm" data-prep-sheet>
      <div className="flex items-start justify-between gap-3">
        <div><Logo size="sm" /><h1 className="mt-3 text-2xl text-ocean-900">Lembar penyiapan · {formatDate(date, "weekday")}</h1><p className="text-xs text-mute">Untuk mitra penyiapan. Berisi produk, jumlah, dan cara penyiapan per kode pesanan. Tanpa nama, alamat, atau harga.</p></div>
        <PrintButton />
      </div>
      {withPrep.length === 0 ? <p className="mt-6 bg-sand-50 px-3 py-3">Belum ada catatan penyiapan untuk tanggal ini.</p> : (
        <table className="mt-5 w-full">
          <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-2 pr-2">Produk</th><th className="py-2 pr-2">Jumlah</th><th className="py-2">Penyiapan</th></tr></thead>
          <tbody>
            {withPrep.map((l) => (
              <tr key={`${l.name}-${l.label}`} className="border-b border-line/60 align-top">
                <td className="py-2 pr-2"><b>{l.name}</b> <span className="text-mute">{l.label}</span><span className="block text-[11px] text-mute">{STORAGE_LABEL[l.storage]}</span></td>
                <td className="whitespace-nowrap py-2 pr-2">{String(Math.round(l.qty * 1000) / 1000).replace(".", ",")} {UNIT_LABEL[l.unit] ?? l.unit}<span className="block text-[11px] text-mute">{l.notes.length} pesanan</span></td>
                <td className="py-2"><ul className="space-y-0.5">{l.notes.map((n, i) => <li key={i}>✂ {n}</li>)}</ul></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-6 text-xs text-mute">Tautan ini berlaku sampai akhir hari setelah tanggal pengiriman.</p>
    </main>
  );
}
