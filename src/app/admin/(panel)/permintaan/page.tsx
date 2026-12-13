// Chef's sourcing desk: restaurants ask for species or sizes outside the range from their account page; answer the
// same day with an offer or a plain no.
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { SourcingAdmin } from "@/components/admin/SourcingAdmin";

export const dynamic = "force-dynamic";

export default async function SourcingPage() {
  await requireAdmin("customers");
  const repo = await getRepo();
  const [requests, accounts] = await Promise.all([repo.listSourcingRequests(), repo.listAccounts()]);
  const phones = Object.fromEntries(accounts.map((a) => [a.id, a.phone]));
  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Penjualan</p>
        <h1 className="text-2xl text-ocean-900">Permintaan restoran</h1>
        <p className="max-w-3xl text-sm text-mute">Jenis atau ukuran di luar katalog yang restoran minta dicarikan dari halaman akunnya. Jawab hari itu juga: bisa (sebutkan harga dan tanggal) atau tidak. Jawaban tampil di akun restoran. Tombol WhatsApp mengirim jawaban yang sama.</p>
      </div>
      <SourcingAdmin requests={requests} phones={phones} />
    </div>
  );
}
