import { ExternalLink } from "lucide-react";
import { getRepo } from "@/lib/data";
import { latestOf, loadIntel, HISTORY_DAYS } from "@/lib/intel/view";
import { LEVEL_LABEL, sourceInfo } from "@/lib/intel/sources";
import { PriceChart, type ChartSeries } from "@/components/admin/intel/PriceChart";
import { AuctionForm } from "@/components/admin/intel/AuctionForm";
import { ClassBadge, formatValue, StaleBadge } from "@/components/admin/intel/Labels";
import { addDays, formatDate } from "@/lib/format";
import type { IntelSeries } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function IntelPricesPage({ searchParams }: { searchParams: Promise<{ produk?: string }> }) {
  const repo = await getRepo();
  const d = await loadIntel(repo);
  const { produk } = await searchParams;
  const linked = d.products.filter((p) => p.is_active && (d.links.get(p.id)?.links.length ?? 0) > 0);
  const product = d.products.find((p) => p.id === produk) ?? linked[0] ?? d.products.find((p) => p.is_active);
  if (!product) return <p className="text-sm text-mute">Belum ada produk.</p>;
  const links = d.links.get(product.id)?.links ?? [];
  const mine = (s: IntelSeries) => links.some((l) => l.source_id === s.source_id && l.commodity_key === s.commodity_key);
  // the chart: national series, Jakarta for chicken and eggs, and the buyer's own auction notes
  const manual = (await repo.listIntelSeries({ source_id: "manual", commodity_keys: [product.id] }));
  const manualObs = manual.length ? await repo.listIntelObservations(manual.map((s) => s.id), addDays(d.today, -HISTORY_DAYS)) : [];
  const chartSeries = [...d.series.filter((s) => mine(s) && s.unit === "Rp/kg" && (s.region_kind === "national" || s.region_code === "dki-jakarta") && s.cadence === "daily"), ...manual];
  const allObs = [...d.obs, ...manualObs];
  const purchases = (await repo.listPurchases({ from: addDays(d.today, -HISTORY_DAYS), to: d.today })).filter((p) => p.product_id === product.id && p.kind === "purchase" && p.unit === "kg" && p.qty > 0 && p.total_cost > 0);
  const costByDay = new Map<string, { kg: number; rp: number }>();
  for (const p of purchases) { const x = costByDay.get(p.delivery_date) ?? { kg: 0, rp: 0 }; x.kg += p.qty; x.rp += p.total_cost; costByDay.set(p.delivery_date, x); }
  const chart: ChartSeries[] = [
    ...chartSeries.map((s) => ({ id: s.id, label: `${LEVEL_LABEL[s.level]}${s.region_kind === "national" ? " (nasional)" : ` (${s.region_name})`}, ${sourceInfo(s.source_id)?.name ?? s.source_id}`, points: allObs.filter((o) => o.series_id === s.id).map((o) => ({ d: o.as_of, v: o.value })), dashed: s.source_id === "manual" })),
    { id: "own-cost", label: "Biaya beli Dipasaria (Belanja subuh)", points: [...costByDay].sort().map(([dd, x]) => ({ d: dd, v: Math.round(x.rp / x.kg) })) },
  ];
  const rowsOf = (xs: IntelSeries[]) => xs.map((s) => ({ s, ...latestOf(s, allObs, d.today) })).sort((a, b) => Number(a.stale) - Number(b.stale) || a.s.level.localeCompare(b.s.level));
  const table = rowsOf([...d.series.filter((s) => mine(s) && (s.region_kind === "national" || s.region_code === "dki-jakarta")), ...manual]);
  const provinceRows = rowsOf(d.series.filter((s) => mine(s) && s.region_kind === "province" && s.region_code !== "dki-jakarta"));
  const ports = d.series.filter((s) => mine(s) && s.region_kind === "port").map((s) => ({ s, ...latestOf(s, d.obs, d.today) })).filter((x) => x.o && !x.stale).sort((a, b) => a.o!.value - b.o!.value);
  const variants = product.variants?.filter((v) => v.is_active && v.unit === "kg") ?? [];

  return (
    <div className="space-y-5">
      <form className="flex flex-wrap items-end gap-2" action="/admin/intel/harga">
        <label className="text-sm"><span className="label">Produk</span>
          <select name="produk" defaultValue={product.id} className="input py-1.5">
            {linked.length > 0 && <optgroup label="Terhubung ke sumber">{linked.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
            <optgroup label="Produk lain">{d.products.filter((p) => p.is_active && !linked.includes(p)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
          </select>
        </label>
        <button className="btn-secondary py-2">Tampilkan</button>
      </form>

      <section className="card p-4">
        <h2 className="text-ocean-900">{product.name}: harga per tingkat, {HISTORY_DAYS} hari</h2>
        {links.length === 0 && <p className="mt-1 text-sm text-mute">Produk ini belum terhubung ke sumber harga luar. Hubungkan di Sumber data.</p>}
        <div className="mt-3"><PriceChart series={chart} /></div>
        {variants.length > 0 && <p className="mt-2 text-xs text-mute">Harga jual Dipasaria sekarang: {variants.map((v) => `${v.label} Rp${v.price_retail.toLocaleString("id-ID")}/kg (rumah tangga), Rp${v.price_business.toLocaleString("id-ID")}/kg (restoran)`).join("; ")}.</p>}
      </section>

      <section className="card p-4">
        <h2 className="text-ocean-900">Harga terbaru dan sumbernya</h2>
        {table.length === 0 ? <p className="mt-1 text-sm text-mute">Belum ada data.</p> : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">Tingkat</th><th className="py-1 pr-2">Wilayah</th><th className="py-1 pr-2 text-right">Nilai</th><th className="py-1 pr-2">Tanggal</th><th className="py-1">Sumber</th></tr></thead>
              <tbody className="divide-y divide-line">
                {table.map(({ s, o, stale }) => (
                  <tr key={s.id} className={stale ? "text-mute" : ""}>
                    <td className="py-1.5 pr-2">{LEVEL_LABEL[s.level]}{s.cadence === "monthly" ? " (rata-rata bulan)" : ""}</td>
                    <td className="py-1.5 pr-2">{s.region_name}</td>
                    <td className="py-1.5 pr-2 text-right font-semibold">{formatValue(o?.value ?? null, s.unit)}</td>
                    <td className="py-1.5 pr-2 whitespace-nowrap">{o ? formatDate(o.as_of, "short") : "—"} <StaleBadge stale={stale} /></td>
                    <td className="py-1.5"><span className="mr-1.5 inline-block"><ClassBadge c={s.data_class} /></span>{s.source_url ? <a href={s.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline">{sourceInfo(s.source_id)?.name}<ExternalLink className="h-3 w-3" /></a> : sourceInfo(s.source_id)?.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {provinceRows.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold">Per provinsi ({provinceRows.length})</summary>
            <ul className="mt-2 divide-y divide-line">{provinceRows.map(({ s, o, stale }) => <li key={s.id} className={`flex justify-between gap-2 py-1 ${stale ? "text-mute" : ""}`}><span>{LEVEL_LABEL[s.level]}, {s.region_name}</span><span><span className="font-semibold">{formatValue(o?.value ?? null, s.unit)}</span> <span className="text-xs text-mute">{o ? formatDate(o.as_of, "short") : ""}</span> <StaleBadge stale={stale} /></span></li>)}</ul>
          </details>
        )}
        {ports.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold">Harga pendaratan per pelabuhan bulan ini ({ports.length})</summary>
            <ul className="mt-2 divide-y divide-line">{ports.map(({ s, o }) => <li key={s.id} className="flex justify-between gap-2 py-1"><span>{s.region_name}</span><span className="font-semibold">{formatValue(o!.value, s.unit)}</span></li>)}</ul>
            <p className="mt-1 text-xs text-mute">Rata-rata bulan berjalan dari PIPP. Ukuran dan mutu berbeda antarpelabuhan.</p>
          </details>
        )}
      </section>

      <section className="card p-4">
        <h2 className="text-ocean-900">Catat harga lelang Muara Baru</h2>
        <p className="mt-1 text-sm text-mute">Belum ada data lelang harian Muara Baru yang terbuka untuk umum. Catatan pembeli disimpan sebagai pengamatan pasar, terpisah dari angka resmi.</p>
        <div className="mt-3"><AuctionForm productId={product.id} today={d.today} recent={manualObs.slice(-10).reverse()} /></div>
      </section>
    </div>
  );
}
