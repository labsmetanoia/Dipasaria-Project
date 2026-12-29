// Corporate gift batches: all companies' batches, and a new one on a company's behalf (sent the list by email).
import Link from "@/components/Link";
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { giftOptions } from "@/lib/giftBatchView";
import { GiftBatchForm } from "@/components/GiftBatchForm";
import { formatDate, rupiah } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Hadiah perusahaan" };

export default async function AdminGiftsPage() {
  await requireAdmin("customers");
  const repo = await getRepo();
  const [batches, accounts, options] = await Promise.all([repo.listGiftBatches(), repo.listAccounts(), giftOptions(repo)]);
  const approved = accounts.filter((a) => a.status === "approved").sort((a, b) => a.business_name.localeCompare(b.business_name));
  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Pesanan</p>
        <h1 className="text-2xl text-ocean-900">Hadiah perusahaan</h1>
        <p className="max-w-3xl text-sm text-mute">Satu hadiah ke banyak penerima: perusahaan membuatnya sendiri dari akun bisnisnya (Akun → Kirim hadiah ke banyak penerima), atau Anda membuatnya di sini dari daftar yang mereka kirim. Setiap penerima menjadi satu pesanan hadiah. Semua pesanan dibuat sekaligus, atau tidak ada yang dibuat sama sekali.</p>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm" data-gift-batches>
          <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="px-4 py-2">Kiriman</th><th className="py-2 pr-2">Perusahaan</th><th className="py-2 pr-2">Penerima</th><th className="py-2 pr-2">Total</th><th className="py-2 pr-4">Bayar</th></tr></thead>
          <tbody>
            {batches.map((b) => (
              <tr key={b.id} className="border-b border-line/60">
                <td className="px-4 py-2"><Link href={`/admin/hadiah/${b.id}`} className="font-semibold text-ocean-900">{b.code}</Link><span className="block text-xs text-mute">{formatDate(b.created_at.slice(0, 10), "short")}</span></td>
                <td className="py-2 pr-2">{b.account_name}</td>
                <td className="py-2 pr-2">{b.recipients}</td>
                <td className="py-2 pr-2">{rupiah(b.total_est)}</td>
                <td className="py-2 pr-4 text-xs">{b.payment_method === "terms" ? "Tempo" : b.paid_at ? "Transfer, lunas" : "Transfer, belum lunas"}</td>
              </tr>
            ))}
            {batches.length === 0 && <tr><td colSpan={5} className="px-4 py-5 text-center text-mute">Belum ada kiriman hadiah perusahaan.</td></tr>}
          </tbody>
        </table>
      </div>
      <h2 className="text-lg text-ocean-900">Buat kiriman untuk perusahaan</h2>
      {approved.length && options.length ? <GiftBatchForm options={options} accounts={approved.map((a) => ({ id: a.id, name: a.business_name }))} defaultSender="" reportBase="/admin/hadiah" /> : <p className="text-sm text-mute">Perlu akun bisnis yang disetujui dan produk hadiah yang tersedia.</p>}
    </div>
  );
}
