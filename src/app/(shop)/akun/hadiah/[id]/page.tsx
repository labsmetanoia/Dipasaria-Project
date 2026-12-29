import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { GiftBatchReport } from "@/components/GiftBatchReport";
import { NOINDEX } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kiriman hadiah", robots: NOINDEX };

export default async function CompanyGiftBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const account = await getCurrentAccount();
  if (!account) redirect("/akun");
  const repo = await getRepo();
  const got = await repo.getGiftBatch((await params).id);
  if (!got || got.batch.account_id !== account.id) notFound();
  const product = (await repo.getProducts()).find((p) => p.variants.some((v) => v.id === got.batch.variant_id));
  const label = `${product?.name ?? ""} ${product?.variants.find((v) => v.id === got.batch.variant_id)?.label ?? ""}`.trim();
  return (
    <div className="container-x max-w-5xl space-y-4 py-8 md:py-12">
      <Link href="/akun/hadiah" className="text-sm text-gold-ink">← Semua kiriman hadiah</Link>
      <h1 className="text-[2.2rem]">Kiriman hadiah {got.batch.code}</h1>
      <GiftBatchReport batch={got.batch} orders={got.orders} giftLabel={label} csvHref={`/akun/hadiah/${got.batch.id}/laporan.csv`} />
    </div>
  );
}
