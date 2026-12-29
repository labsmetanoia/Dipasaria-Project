// A company's gifts to many recipients: past batches and a new one.
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { giftOptions } from "@/lib/giftBatchView";
import { GiftBatchForm } from "@/components/GiftBatchForm";
import { formatDate, rupiah } from "@/lib/format";
import { NOINDEX } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kirim hadiah ke banyak penerima", robots: NOINDEX };

export default async function CompanyGiftsPage() {
  const account = await getCurrentAccount();
  if (!account || account.status !== "approved") redirect("/akun");
  const repo = await getRepo();
  const [batches, options] = await Promise.all([repo.listGiftBatches({ accountId: account.id }), giftOptions(repo)]);
  return (
    <div className="container-x max-w-5xl space-y-6 py-8 md:py-12">
      <div>
        <Link href="/akun" className="text-sm text-gold-ink">← {account.business_name}</Link>
        <h1 className="mt-2 text-[2.4rem]">Kirim hadiah ke banyak penerima</h1>
        <p className="max-w-3xl text-sm text-mute">Untuk hadiah perusahaan (Lebaran, Imlek, akhir tahun): kirim satu jenis hadiah ke puluhan sampai ratusan alamat. Setiap penerima mendapat paket dengan kartu ucapan, tanpa nota harga, diantar dingin atau beku. Anda menerima satu tagihan dan satu laporan pengiriman yang dirinci per alamat.</p>
      </div>
      {batches.length > 0 && (
        <div className="card p-5">
          <h2 className="text-lg text-ocean-900">Kiriman sebelumnya</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {batches.map((b) => <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><Link href={`/akun/hadiah/${b.id}`} className="font-semibold text-ocean-900">{b.code}</Link><span className="text-mute">{b.recipients} penerima · {rupiah(b.total_est)} · {formatDate(b.created_at.slice(0, 10), "short")}</span></li>)}
          </ul>
        </div>
      )}
      {options.length ? <GiftBatchForm options={options} defaultSender={account.business_name} reportBase="/akun/hadiah" /> : <p className="text-sm text-mute">Belum ada hadiah yang bisa dipesan saat ini.</p>}
    </div>
  );
}
