import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { can } from "@/lib/roles";
import { GiftBatchReport } from "@/components/GiftBatchReport";
import { GiftBatchPaid } from "@/components/admin/GiftBatchPaid";

export const dynamic = "force-dynamic";

export default async function AdminGiftBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin("customers");
  const repo = await getRepo();
  const got = await repo.getGiftBatch((await params).id);
  if (!got) notFound();
  const product = (await repo.getProducts()).find((p) => p.variants.some((v) => v.id === got.batch.variant_id));
  const label = `${product?.name ?? ""} ${product?.variants.find((v) => v.id === got.batch.variant_id)?.label ?? ""}`.trim();
  const unpaid = got.orders.filter((o) => o.status !== "cancelled" && o.payment_status !== "paid").length;
  return (
    <div className="space-y-4">
      <Link href="/admin/hadiah" className="text-sm text-gold-ink">← Hadiah perusahaan</Link>
      <h1 className="text-2xl text-ocean-900">Kiriman hadiah {got.batch.code} · {got.batch.account_name}</h1>
      {got.batch.payment_method === "transfer" && can(me.role, "payments") && unpaid > 0 && <GiftBatchPaid id={got.batch.id} count={unpaid} />}
      <GiftBatchReport batch={got.batch} orders={got.orders} giftLabel={label} csvHref={`/akun/hadiah/${got.batch.id}/laporan.csv`} admin />
    </div>
  );
}
