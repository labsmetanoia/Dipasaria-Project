// Spec cards of one restaurant: how its chef wants each size prepared and packed. Shown on its orders, the packing
// sheet and the cleaning partner's sheet, and pre-selected when the restaurant orders.
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { SpecCardsAdmin, type SpecProduct } from "@/components/admin/SpecCardsAdmin";

export const dynamic = "force-dynamic";

export default async function SpecCardsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("customers");
  const { id } = await params;
  const repo = await getRepo();
  const [account, specs, products] = await Promise.all([repo.getAccount(id), repo.listAccountSpecs(id), repo.getProducts()]);
  if (!account) notFound();
  // sizes a restaurant can order every day (not seasonal pre-orders)
  const options: SpecProduct[] = products.filter((p) => !p.campaign_id).map((p) => ({
    id: p.id, name: p.name,
    variants: p.variants.map((v) => ({ id: v.id, label: v.label })),
    prep_options: p.prep_options.map((o) => ({ id: o.id, label: o.label, surcharge: o.surcharge })),
  }));
  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow"><Link href={`/admin/pelanggan?id=${account.id}`} className="hover:underline">Pelanggan</Link></p>
        <h1 className="text-2xl text-ocean-900">Kartu spesifikasi: {account.business_name}</h1>
        <p className="max-w-3xl text-sm text-mute">Per ukuran: cara penyiapan, berat per porsi, kemasan, dan catatan, sesuai kesepakatan dengan chef. Kartu tampil di halaman pesanan, lembar pengemasan, lembar penyiapan untuk mitra penyiapan, dan akun restoran. Saat restoran memesan ukuran itu, cara penyiapan di kartu otomatis terpilih.</p>
      </div>
      <SpecCardsAdmin accountId={account.id} specs={specs} products={options} />
    </div>
  );
}
