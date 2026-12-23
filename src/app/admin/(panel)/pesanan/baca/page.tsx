// Pesanan dari WhatsApp: paste a restaurant's chat message, check the draft the reader makes, place it.
import Link from "@/components/Link";
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { availableDates } from "@/lib/pricing";
import { jamRange, nowJakarta } from "@/lib/format";
import { allowedPayments } from "@/lib/standing";
import { buildLedger, termsBlock } from "@/lib/receivables";
import { readerConfigured, READER_MODEL } from "@/lib/orderReaderAi";
import { WaOrderReader } from "@/components/admin/WaOrderReader";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pesanan dari WhatsApp" };

export default async function ReadOrderPage({ searchParams }: { searchParams: Promise<{ akun?: string }> }) {
  await requireAdmin("customers");
  const { akun } = await searchParams;
  const repo = await getRepo();
  const [accounts, products, settings, areas, slots, receivables] = await Promise.all([repo.listAccounts(), repo.getProducts(), repo.getSettings(), repo.getAreas(), repo.getSlots(), repo.listReceivables()]);
  const restaurants = accounts
    .filter((a) => a.status === "approved")
    .sort((a, b) => a.business_name.localeCompare(b.business_name))
    .map((a) => {
      // tempo is offered only when the restaurant's own checkout would accept it (no invoice overdue past the grace days)
      const ledger = buildLedger(a, receivables.orders, receivables.payments, receivables.allocations);
      const blocked = a.payment_terms === "prepaid" ? null : termsBlock(ledger, a, settings, 0);
      // the credit limit is checked against the draft's total on the page (balance passed along), and again when placing
      return { ...a, access_code: null, notes: "", payments: allowedPayments(a).filter((p) => !(blocked && p === "terms")), termsBlocked: blocked, balance: ledger.balance }; // no secrets to the browser
    });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Pesanan</p>
          <h1 className="text-2xl text-ocean-900">Pesanan dari WhatsApp</h1>
          <p className="max-w-3xl text-sm text-mute">Tempel pesan pesanan dari restoran. Pembaca menyusun draf dari katalog (produk, ukuran, jumlah, penyiapan, tanggal) dengan harga dan tempo restoran itu. Bagian yang perlu dicek diberi tanda. Pesanan baru dibuat setelah Anda menekan Buat pesanan.</p>
        </div>
        <Link href="/admin/pesanan" className="btn-ghost text-sm">Kembali ke pesanan</Link>
      </div>
      {!readerConfigured() && <p className="bg-warn-50 px-4 py-3 text-sm text-warn-600">Pembaca pesanan belum aktif: isi <b>ANTHROPIC_API_KEY</b> di pengaturan hosting (lihat Sistem). Draf tetap bisa disusun manual di bawah.</p>}
      <WaOrderReader
        accounts={restaurants}
        initialAccount={restaurants.some((a) => a.id === akun) ? akun! : ""}
        products={products}
        settings={settings}
        areas={areas}
        slots={slots.filter((s) => s.is_active && s.segment !== "retail").map((s) => ({ id: s.id, label: `${s.label} ${jamRange(s.start_time, s.end_time)}` }))}
        dates={availableDates(settings, nowJakarta())}
        readerOn={readerConfigured()}
        model={READER_MODEL}
      />
    </div>
  );
}
