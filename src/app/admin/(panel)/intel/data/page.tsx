// Data explorer: pick a source and a commodity, see every series the platform holds for it, and download the values.
import { Download } from "lucide-react";
import { getRepo } from "@/lib/data";
import { addDays, formatDate, nowJakarta } from "@/lib/format";
import { CLASS_LABEL, INTEL_SOURCES, LEVEL_LABEL } from "@/lib/intel/sources";
import { pihpsEnabled } from "@/lib/intel/pihps";
import { isStale } from "@/lib/intel/signals";
import { PriceChart, type ChartSeries } from "@/components/admin/intel/PriceChart";
import { ClassBadge, formatValue, StaleBadge } from "@/components/admin/intel/Labels";

export const dynamic = "force-dynamic";

const PERIODS = [[30, "30 hari"], [120, "120 hari"], [365, "1 tahun"], [1095, "3 tahun"]] as const;
const SERIES_SOURCES = INTEL_SOURCES.filter((s) => ["pipp", "sp2kp", "manual", ...(pihpsEnabled() ? ["pihps"] : [])].includes(s.id));

export default async function IntelDataPage({ searchParams }: { searchParams: Promise<{ sumber?: string; komoditas?: string; hari?: string }> }) {
  const repo = await getRepo();
  const q = await searchParams;
  const today = nowJakarta().date;
  const source = SERIES_SOURCES.find((s) => s.id === q.sumber)?.id ?? "sp2kp";
  const days = PERIODS.find(([d]) => String(d) === q.hari)?.[0] ?? 120;
  const all = await repo.listIntelSeries({ source_id: source });
  const commodities = [...new Map(all.map((s) => [s.commodity_key, s.latin_name ? `${s.name} (${s.latin_name})` : s.name])).entries()].sort((a, b) => a[1].localeCompare(b[1], "id"));
  const key = commodities.find(([k]) => k === q.komoditas)?.[0] ?? commodities[0]?.[0] ?? "";
  const series = all.filter((s) => s.commodity_key === key);
  const obs = series.length ? await repo.listIntelObservations(series.map((s) => s.id), addDays(today, -days)) : [];
  const rows = series.map((s) => { const mine = obs.filter((o) => o.series_id === s.id); const o = mine.at(-1) ?? null; return { s, o, n: mine.length, stale: o ? isStale(s, o.as_of, today) : true }; }).sort((a, b) => (a.s.region_kind === "national" ? 0 : 1) - (b.s.region_kind === "national" ? 0 : 1) || a.s.level.localeCompare(b.s.level) || a.s.region_name.localeCompare(b.s.region_name, "id"));
  // one line per price level: daily values for short periods, monthly averages for long ones (whichever exists)
  const national = series.filter((s) => s.region_kind === "national" && s.unit === "Rp/kg");
  const want = days > 120 ? "monthly" : "daily";
  const picked = national.some((s) => s.cadence === want) ? national.filter((s) => s.cadence === want) : national;
  const chart: ChartSeries[] = picked.map((s) => ({ id: s.id, label: `${LEVEL_LABEL[s.level]}${s.cadence === "monthly" ? " (rata-rata bulanan)" : ""}`, points: obs.filter((o) => o.series_id === s.id).map((o) => ({ d: o.as_of, v: o.value })) }));
  const href = `/admin/intel/data/unduh?${new URLSearchParams({ sumber: source, komoditas: key, hari: String(days) })}`;
  return (
    <div className="space-y-5">
      <section className="card p-4">
        <form className="flex flex-wrap items-end gap-2" action="/admin/intel/data">
          <label className="text-sm"><span className="label">Sumber</span><select name="sumber" defaultValue={source} className="input py-1.5">{SERIES_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="min-w-0 text-sm"><span className="label">Komoditas</span><select name="komoditas" defaultValue={key} className="input max-w-[18rem] py-1.5">{commodities.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className="text-sm"><span className="label">Periode</span><select name="hari" defaultValue={String(days)} className="input py-1.5">{PERIODS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select></label>
          <button className="btn-secondary py-2">Tampilkan</button>
        </form>
        <p className="mt-2 text-xs text-mute">Setelah mengganti sumber, tekan Tampilkan supaya daftar komoditasnya ikut berganti.</p>
      </section>

      {series.length === 0 ? <p className="card p-4 text-sm text-mute">Belum ada data dari sumber ini. Buka Sumber data lalu tekan &quot;Ambil data sekarang&quot;.</p> : (
        <section className="card p-4" data-explorer>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-ocean-900">{commodities.find(([k]) => k === key)?.[1]}: {rows.length} deret, {obs.length.toLocaleString("id-ID")} nilai</h2>
            <a href={href} className="btn-primary py-2" data-download="harga"><Download className="h-4 w-4" /> Unduh CSV</a>
          </div>
          {chart.some((c) => c.points.length > 0) && <div className="mt-3"><PriceChart series={chart} /></div>}
          <div className="mt-3 max-h-[28rem] overflow-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 bg-white"><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">Tingkat</th><th className="py-1 pr-2">Wilayah</th><th className="py-1 pr-2">Irama</th><th className="py-1 pr-2 text-right">Nilai terakhir</th><th className="py-1 pr-2">Tanggal</th><th className="py-1 pr-2 text-right">Jumlah nilai</th><th className="py-1">Jenis</th></tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ s, o, n, stale }) => (
                  <tr key={s.id} className={stale ? "text-mute" : ""}><td className="py-1.5 pr-2">{LEVEL_LABEL[s.level]}</td><td className="py-1.5 pr-2">{s.region_name}</td><td className="py-1.5 pr-2">{s.cadence === "daily" ? "Harian" : s.cadence === "weekly" ? "Mingguan" : "Bulanan"}</td><td className="py-1.5 pr-2 text-right font-semibold">{formatValue(o?.value ?? null, s.unit)}</td><td className="py-1.5 pr-2 whitespace-nowrap">{o ? formatDate(o.as_of, "short") : "—"} <StaleBadge stale={stale && o !== null} /></td><td className="py-1.5 pr-2 text-right">{n}</td><td className="py-1.5"><span title={CLASS_LABEL[s.data_class]}><ClassBadge c={s.data_class} /></span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card p-4">
        <h2 className="text-ocean-900">Unduhan lain</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <a href="/admin/intel/data/unduh?jenis=pemasok" className="btn-secondary py-2" data-download="pemasok"><Download className="h-4 w-4" /> Direktori pemasok (CSV)</a>
          <a href="/admin/intel/data/unduh?jenis=perdagangan" className="btn-secondary py-2" data-download="perdagangan"><Download className="h-4 w-4" /> Perdagangan per tahun (CSV)</a>
        </div>
        <p className="mt-2 text-xs text-mute">Berkas CSV memuat tanggal, nilai, tingkat harga, wilayah, jenis data, sumber, dan tautannya di setiap baris, sehingga setiap angka dapat diperiksa ulang.</p>
      </section>
    </div>
  );
}
