import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { ReportView } from "@/components/admin/ReportView";
import { FunnelReport } from "@/components/admin/FunnelReport";
import { RatingsReport, RetentionReport } from "@/components/admin/CustomerReports";
import { buildRetention } from "@/lib/retention";
import { SITE_URL } from "@/lib/config";
import { addDays, formatDate, nowJakarta, rupiah } from "@/lib/format";

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireAdmin("finance");
  const sp = await searchParams;
  const today = nowJakarta().date;
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : addDays(today, -13);
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : addDays(today, 1);
  const repo = await getRepo();
  const [rows, purchases, claims, funnel, products] = await Promise.all([repo.salesReport(from, to), repo.listPurchases({ from, to }), repo.listClaims({ limit: 500 }), repo.funnelReport(from, to), repo.getProducts({ includeInactive: true })]);
  // customers: ratings in the period; retention over a fixed 180 days (it needs a longer view than one report period)
  const RETENTION_DAYS = 180;
  const [ratings, ratingSummary, facts, customers, settings, refundRows] = await Promise.all([repo.listRatings({ since: from, limit: 500 }), repo.productRatings(), repo.listOrderFacts(addDays(today, -RETENTION_DAYS)), repo.listCustomers(5000), repo.getSettings(), repo.listRefunds({ from, to })]);
  const ratingsInRange = ratings.filter((r) => nowJakarta(new Date(r.created_at)).date <= to);
  const retention = buildRetention(facts, today);
  const paidByDate = new Map<string, number>();
  for (const p of purchases) if (p.kind === "purchase") paidByDate.set(p.delivery_date, (paidByDate.get(p.delivery_date) ?? 0) + p.total_cost);
  const inRange = claims.filter((c) => c.created_at.slice(0, 10) >= from && c.created_at.slice(0, 10) <= to);
  const refunds = inRange.reduce((s, c) => s + (c.refund_amount ?? 0), 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">Laporan</p><h1 className="text-2xl text-ocean-900">Penjualan dan margin</h1><p className="text-sm text-mute">Tiga angka penentu bisnis ini: margin kotor di atas 12%, susut di bawah 4%, dan uang tertagih dalam 7 hari.</p></div>
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <label><span className="label">Dari</span><input type="date" name="from" defaultValue={from} className="input py-1.5" /></label>
          <label><span className="label">Sampai</span><input type="date" name="to" defaultValue={to} className="input py-1.5" /></label>
          <button className="btn-secondary py-1.5">Tampilkan</button>
        </form>
      </div>
      <ReportView rows={rows} from={from} to={to} />
      <FunnelReport rows={funnel} products={products} />
      <RatingsReport ratings={ratingsInRange} products={products} summary={ratingSummary} />
      <RetentionReport data={retention} days={RETENTION_DAYS} storeName={settings.store_name} siteUrl={SITE_URL} mayPromote={customers.filter((c) => c.marketing_opt_in).map((c) => c.phone)} />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-5 text-sm">
          <h2 className="text-ocean-900">Modal belanja subuh tercatat</h2>
          <p className="text-xs text-mute">Dari catatan di Belanja subuh. Rasio di atas 88% berarti margin kotor di bawah 12%.</p>
          {paidByDate.size === 0 ? <p className="mt-3 text-mute">Belum ada pembelian tercatat pada rentang ini.</p> : (
            <table className="mt-3 w-full">
              <thead className="text-left text-xs text-mute"><tr><th className="py-1">Tanggal</th><th className="text-right">Dibayar</th><th className="text-right">Penjualan</th><th className="text-right">Rasio</th></tr></thead>
              <tbody className="divide-y divide-line">{[...paidByDate].sort().map(([d, paid]) => { const s = rows.find((r) => r.date === d)?.sales ?? 0; return <tr key={d}><td className="py-1.5">{formatDate(d, "short")}</td><td className="text-right">{rupiah(paid)}</td><td className="text-right">{rupiah(s)}</td><td className={`text-right ${s && paid / s > 0.88 ? "font-bold text-gold-ink" : ""}`}>{s ? `${((paid / s) * 100).toFixed(0)}%` : "—"}</td></tr>; })}</tbody>
            </table>
          )}
        </div>
        <div className="card p-5 text-sm">
          <h2 className="text-ocean-900">Laporan garansi</h2>
          <p className="mt-2">{inRange.length} laporan · {inRange.filter((c) => c.status === "open").length} menunggu · pengembalian dana disetujui {rupiah(refunds)}</p>
          <p className="text-xs text-mute">Rincian dan keputusan di menu Garansi.</p>
        </div>
        <div className="card p-5 text-sm md:col-span-2" data-refund-report>
          <h2 className="text-ocean-900">Pengembalian dana tercatat</h2>
          <p className="text-xs text-mute">Dana yang benar-benar dikirim kembali ke pelanggan pada rentang ini, dengan bukti. Dicatat di halaman pesanan.</p>
          {refundRows.length === 0 ? <p className="mt-3 text-mute">Belum ada pengembalian dana tercatat.</p> : (
            <table className="mt-3 w-full">
              <thead className="text-left text-xs text-mute"><tr><th className="py-1">Tanggal</th><th>Pesanan</th><th>Cara</th><th className="text-right">Jumlah</th><th className="text-right">Bukti</th></tr></thead>
              <tbody className="divide-y divide-line">{refundRows.map((r) => <tr key={r.id}><td className="py-1.5">{formatDate(r.refunded_on, "short")}</td><td><a href={`/admin/pesanan/${r.order_id}`} className="font-semibold text-gold-ink">{r.order_code}</a> <span className="text-mute">{r.customer_name}</span></td><td>{r.method === "transfer" ? "Transfer" : r.method === "cash" ? "Tunai" : r.method === "qris" ? "QRIS" : r.method === "va" ? "VA" : "Lainnya"}{r.reference ? ` · ${r.reference}` : ""}</td><td className="text-right">{rupiah(r.amount)}</td><td className="text-right">{r.proof ? "ada" : <span className="text-gold-ink">belum</span>}</td></tr>)}</tbody>
              <tfoot><tr className="border-t border-line font-bold"><td className="py-1.5" colSpan={3}>Total</td><td className="text-right">{rupiah(refundRows.reduce((t, r) => t + r.amount, 0))}</td><td /></tr></tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
