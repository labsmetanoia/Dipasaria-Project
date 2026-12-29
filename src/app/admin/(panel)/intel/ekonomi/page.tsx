// Economy and trade: food-price changes (ten strategic foods), reference prices set by regulation against the
// market, Indonesia's trade in fish, poultry meat and eggs, and official statistics from BPS once its key is set.
import { ExternalLink } from "lucide-react";
import { getRepo } from "@/lib/data";
import { addDays, formatDate, nowJakarta } from "@/lib/format";
import { intelSeriesId, sourceInfo } from "@/lib/intel/sources";
import { pihpsEnabled } from "@/lib/intel/pihps";
import { SP2KP_FOODS } from "@/lib/intel/sp2kp";
import { HS_CODES } from "@/lib/intel/comtrade";
import { comparableRef, foodTable, referenceTable, tradeTable } from "@/lib/intel/economy";
import { BPS_ATTRIBUTION, bpsKey, pivot, type BpsIndicator, type BpsTable } from "@/lib/intel/bps";
import { isStale } from "@/lib/intel/signals";
import { monthlyMean, monthName } from "@/lib/intel/season";
import { ReferenceEditor } from "@/components/admin/intel/ReferenceEditor";
import { UpgradeNotice } from "@/components/admin/intel/UpgradeNotice";
import { ClassBadge, StaleBadge } from "@/components/admin/intel/Labels";
import { Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const pct = (x: number | null) => (x === null ? "—" : `${x > 0 ? "+" : ""}${(x * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`);
const usdM = (v: number) => (v < 1e3 ? `US$${Math.round(v)}` : v < 1e6 ? `US$${Math.round(v / 1e3).toLocaleString("id-ID")} ribu` : `US$${(v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: v >= 1e8 ? 0 : 1 })} juta`);
const per = (unit: string) => unit.replace(/^Rp/, "");
const tone = (x: number | null) => (x === null ? "" : x > 0.005 ? "text-gold-ink" : x < -0.005 ? "text-success-600" : "");

export default async function IntelEconomyPage() {
  const repo = await getRepo();
  const today = nowJakarta().date;
  const foodIds = SP2KP_FOODS.map((f) => intelSeriesId("sp2kp", f.key, "consumer", "national", "id", "daily"));
  const [foodSeries, foodDaily, savedRefs, trade] = await Promise.all([
    repo.listIntelSeries({ ids: foodIds }),
    repo.listIntelObservations(foodIds, addDays(`${today.slice(0, 7)}-01`, -430)),
    repo.listIntelReferences().catch(() => null),
    repo.listIntelTrade().catch(() => null),
  ]);
  const refs = savedRefs?.map((r) => comparableRef(r, pihpsEnabled())) ?? null;
  // monthly averages of the daily prices; a month counts once it has ten of them
  const foodObs = foodIds.flatMap((id) => monthlyMean(foodDaily.filter((o) => o.series_id === id)).map((o) => ({ ...o, series_id: id, fetched_at: "" })));
  const food = foodTable(SP2KP_FOODS.map((f) => foodSeries.find((s) => s.commodity_key === f.key)).filter((s) => s !== undefined), foodObs, today);
  // reference prices against the national daily series
  const refSeries = refs ? await repo.listIntelSeries({ ids: refs.map((r) => intelSeriesId(r.source_id, r.commodity_key, r.level, "national", "id", "daily")) }) : [];
  const refObs = refSeries.length ? await repo.listIntelObservations(refSeries.map((s) => s.id), addDays(today, -60)) : [];
  const refRows = refs ? referenceTable(refs, (r) => {
    const s = refSeries.find((x) => x.source_id === r.source_id && x.commodity_key === r.commodity_key && x.level === r.level);
    const o = s ? refObs.filter((x) => x.series_id === s.id).at(-1) : undefined;
    return s && o ? { value: o.value, as_of: o.as_of, stale: isStale(s, o.as_of, today) } : null;
  }) : [];
  const lines = trade ? tradeTable(trade) : [];
  const years = [...new Set(lines.flatMap((l) => l.years.map((y) => y.period)))].sort();
  const sp2kp = sourceInfo("sp2kp"), comtrade = sourceInfo("comtrade");
  // official statistics from BPS: shown once a key is set and the first collection has run
  const [bpsInd, bpsTabs] = await Promise.all([repo.getIntelLayer("bps-indicators").catch(() => null), repo.getIntelLayer("bps-tables").catch(() => null)]);
  const indicators = ((bpsInd?.data as { items?: BpsIndicator[] } | undefined)?.items ?? []);
  const bpsTables = ((bpsTabs?.data as { tables?: BpsTable[] } | undefined)?.tables ?? []);
  const bpsOn = bpsKey() !== null;
  const fmt = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 2 });

  return (
    <div className="space-y-5">
      <section className="card p-4" data-food-prices>
        <h2 className="text-ocean-900">Harga pangan strategis</h2>
        <p className="mt-1 max-w-3xl text-sm text-mute">Rata-rata bulanan harga konsumen nasional untuk sepuluh pangan yang dipantau Kementerian Perdagangan. Perubahannya memberi gambaran tekanan harga pangan dan daya beli pelanggan. Ini bukan angka inflasi resmi (IHK) dari BPS.</p>
        {food.rows.length === 0 ? <p className="mt-2 text-sm text-mute">Belum ada data. Buka Sumber data lalu tekan &quot;Ambil data sekarang&quot;.</p> : (
          <>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">Pangan</th><th className="py-1 pr-2 text-right">{food.month ? `${monthName(Number(food.month.slice(5, 7)) - 1)} ${food.month.slice(0, 4)}` : "Bulan terakhir"}</th><th className="py-1 pr-2 text-right">Dari bulan sebelumnya</th><th className="py-1 pr-2 text-right">Dari setahun sebelumnya</th><th className="py-1 text-right">Bulan berjalan</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {food.rows.map((r) => (
                    <tr key={r.key}><td className="py-1.5 pr-2">{r.name}</td><td className="py-1.5 pr-2 text-right font-semibold">{rp(r.value)}{per(r.unit)}</td><td className={`py-1.5 pr-2 text-right ${tone(r.mom)}`}>{pct(r.mom)}</td><td className={`py-1.5 pr-2 text-right ${tone(r.yoy)}`}>{pct(r.yoy)}</td><td className="py-1.5 text-right text-mute">{r.running === null ? "—" : `${rp(r.running)}${per(r.unit)}`}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {food.medianYoy !== null && <p className="mt-2 text-sm"><Badge tone="warn">Perkiraan</Badge> {food.rose} dari {food.compared} pangan lebih mahal daripada setahun sebelumnya; nilai tengah perubahannya <b className={tone(food.medianYoy)}>{pct(food.medianYoy)}</b>. Tanpa bobot belanja rumah tangga, jadi bukan pengganti inflasi resmi.</p>}
            <p className="mt-2 text-xs text-mute"><span className="mr-1.5 inline-block"><ClassBadge c="estimate" /></span>Dihitung dari harga harian {sp2kp?.url ? <a href={sp2kp.url} target="_blank" rel="noreferrer" className="underline">{sp2kp.name} ({sp2kp.publisher}) <ExternalLink className="inline h-3 w-3" /></a> : null}. Bulan berjalan belum lengkap.</p>
          </>
        )}
      </section>

      <section className="card p-4" data-reference-prices>
        <h2 className="text-ocean-900">Harga acuan pemerintah dan harga pasar</h2>
        <p className="mt-1 max-w-3xl text-sm text-mute">Harga yang ditetapkan peraturan, dibandingkan dengan harga pasar nasional terbaru. Harga produsen di bawah batas bawah menandakan pasokan longgar; harga konsumen di atas batas atas menandakan pasokan ketat.</p>
        {refs === null ? <div className="mt-3"><UpgradeNotice file="supabase/upgrade-2026-12-intel-3.sql" /></div> : (
          <>
            {refRows.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">Harga acuan</th><th className="py-1 pr-2 text-right">Acuan</th><th className="py-1 pr-2 text-right">Harga pasar</th><th className="py-1 pr-2 text-right">Selisih</th><th className="py-1">Peraturan</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {refRows.map(({ ref, market, as_of, stale, gap, breach }) => (
                      <tr key={ref.id}>
                        <td className="py-1.5 pr-2">{ref.name}<br /><span className="text-xs text-mute">{ref.kind === "floor" ? "Batas bawah" : "Batas atas"}{ref.note ? `. ${ref.note}` : ""}</span></td>
                        <td className="py-1.5 pr-2 text-right font-semibold whitespace-nowrap">{rp(ref.value)}/kg</td>
                        <td className="py-1.5 pr-2 text-right whitespace-nowrap">{market === null ? "—" : `${rp(market)}/kg`}{as_of ? <><br /><span className="text-xs text-mute">{formatDate(as_of, "short")}</span> <StaleBadge stale={stale} /></> : null}</td>
                        <td className="py-1.5 pr-2 text-right whitespace-nowrap">{pct(gap)} {breach && <Badge tone={ref.kind === "floor" ? "success" : "coral"}>{ref.kind === "floor" ? "Di bawah acuan" : "Di atas acuan"}</Badge>}</td>
                        <td className="py-1.5 text-xs">{ref.source_url ? <a href={ref.source_url} target="_blank" rel="noreferrer" className="underline">{ref.regulation || "Peraturan"} <ExternalLink className="inline h-3 w-3" /></a> : ref.regulation}{ref.valid_from ? `, berlaku ${formatDate(ref.valid_from, "short")}` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-3"><ReferenceEditor refs={refs} /></div>
            <p className="mt-2 text-xs text-mute">Peraturan dapat berubah. Periksa angka terhadap peraturan yang berlaku, lalu ubah di sini bila perlu. Harga acuan ayam hidup di peternak tidak dibandingkan karena belum ada sumber harga ayam hidup; harga patokan ikan KKP berbeda per pelabuhan dan belum dimasukkan.</p>
          </>
        )}
      </section>

      <section className="card p-4" data-trade>
        <h2 className="text-ocean-900">Perdagangan Indonesia: ikan, unggas, dan telur</h2>
        <p className="mt-1 max-w-3xl text-sm text-mute">Nilai ekspor dan impor per tahun dengan seluruh dunia, dan harga rata-rata per kg (nilai ÷ berat). Ekspor yang kuat menarik pasokan dari pasar dalam negeri; harga impor memberi patokan untuk produk seperti salmon dan dori.</p>
        {trade === null ? <div className="mt-3"><UpgradeNotice file="supabase/upgrade-2026-12-intel-3.sql" /></div> : lines.length === 0 ? (
          <p className="mt-2 text-sm text-mute">Belum ada data perdagangan. UN Comtrade membatasi akses tanpa kunci hanya beberapa permintaan sebelum jeda sekitar 20 menit. Tekan &quot;Ambil data sekarang&quot; di Sumber data, atau pasang kunci gratis <code>COMTRADE_API_KEY</code> di Netlify supaya pengambilan lancar.</p>
        ) : (
          <>
            {(["X", "M"] as const).map((flow) => (
              <div key={flow} className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">{flow === "X" ? "Ekspor" : "Impor"}</th>{years.map((y) => <th key={y} className="py-1 pr-2 text-right">{y}</th>)}<th className="py-1 pr-2 text-right">Perubahan</th><th className="py-1 text-right">US$/kg terakhir</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {HS_CODES.map((c) => { const l = lines.find((x) => x.hs === c.hs && x.flow === flow); if (!l) return null; const last = l.years.at(-1); return (
                      <tr key={c.hs}><td className="py-1.5 pr-2">{c.label} <span className="text-xs text-mute">HS {c.hs}</span></td>{years.map((y) => { const v = l.years.find((x) => x.period === y); return <td key={y} className="py-1.5 pr-2 text-right whitespace-nowrap">{v ? usdM(v.value_usd) : "—"}</td>; })}<td className="py-1.5 pr-2 text-right">{pct(l.yoy)}</td><td className="py-1.5 text-right">{last?.unit ? last.unit.toLocaleString("id-ID", { maximumFractionDigits: 2 }) : "—"}</td></tr>
                    ); })}
                  </tbody>
                </table>
              </div>
            ))}
            <p className="mt-2 text-xs text-mute"><span className="mr-1.5 inline-block"><ClassBadge c="official" /></span>{comtrade?.url ? <a href={comtrade.url} target="_blank" rel="noreferrer" className="underline">{comtrade.name} ({comtrade.publisher}) <ExternalLink className="inline h-3 w-3" /></a> : null}. US$/kg dihitung dari nilai dan berat (perkiraan). Data tahun terakhir bisa belum lengkap atau direvisi.</p>
          </>
        )}
      </section>

      <section className="card p-4" data-bps>
        <h2 className="text-ocean-900">Statistik resmi BPS</h2>
        <p className="mt-1 max-w-3xl text-sm text-mute">Indikator utama nasional (termasuk inflasi resmi) dan tabel produksi perikanan dan peternakan, langsung dari Badan Pusat Statistik. Diperbarui setiap Senin.</p>
        {indicators.length === 0 && bpsTables.length === 0 ? (
          <p className="mt-2 text-sm text-mute" data-bps-off>{bpsOn ? "Kunci BPS sudah dipasang, tetapi belum ada data. Buka Sumber data, tekan \"Ambil data sekarang\", lalu lihat catatan pengambilan bila ada yang gagal." : "Belum aktif: kunci BPS belum dipasang. Setelah BPS menyetujui penggunaan untuk usaha, pasang kuncinya di Netlify sebagai BPS_API_KEY; data muncul pada pengambilan berikutnya."}</p>
        ) : (
          <>
            {indicators.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm" data-bps-indicators>
                  <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">Indikator</th><th className="py-1 pr-2 text-right">Nilai terbaru</th><th className="py-1 pr-2">Periode</th><th className="py-1">Sumber data BPS</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {indicators.map((x, i) => (
                      <tr key={`${x.title}|${i}`}><td className="py-1.5 pr-2">{x.title}{x.desc && x.desc !== x.title ? <><br /><span className="text-xs text-mute">{x.desc}</span></> : null}</td><td className="py-1.5 pr-2 text-right font-semibold whitespace-nowrap">{fmt(x.value)} {x.unit}</td><td className="py-1.5 pr-2 text-xs">{x.period ?? "tidak disebutkan BPS"}</td><td className="py-1.5 text-xs">{x.source || "—"}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {bpsTables.map((t) => { const pv = pivot(t); return (
              <div key={t.var_id} className="mt-4" data-bps-table={t.var_id}>
                <p className="text-sm font-semibold text-ocean-950">{t.title} <span className="font-normal text-mute">({t.unit || "satuan tidak disebutkan"})</span></p>
                <div className="mt-1 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">{t.subject}</th>{pv.columns.map((c) => <th key={c} className="py-1 pr-2 text-right">{c}</th>)}</tr></thead>
                    <tbody className="divide-y divide-line">{pv.rows.map((r) => <tr key={r.label}><td className="py-1.5 pr-2">{r.label}</td>{r.values.map((v, i) => <td key={i} className="py-1.5 pr-2 text-right whitespace-nowrap">{v === null ? "—" : fmt(v)}</td>)}</tr>)}</tbody>
                  </table>
                </div>
                <p className="mt-1 text-xs text-mute">{pv.hidden > 0 ? `${pv.hidden} baris lain tidak ditampilkan. ` : ""}{t.note}</p>
              </div>
            ); })}
            <p className="mt-3 text-xs text-mute"><span className="mr-1.5 inline-block"><ClassBadge c="official" /></span>{BPS_ATTRIBUTION} Diambil {bpsInd ? formatDate(bpsInd.fetched_at.slice(0, 10), "short") : bpsTabs ? formatDate(bpsTabs.fetched_at.slice(0, 10), "short") : ""}. Angka BPS dapat direvisi; periksa periode dan catatan tiap tabel. Halaman ini bukan produk resmi BPS.</p>
          </>
        )}
      </section>

      <section className="rounded-lg bg-sand-100 p-3 text-sm">
        <p className="font-semibold">Yang belum ada di halaman ini</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink/80">
          <li>Produksi per provinsi dan rincian inflasi per kelompok barang dari BPS: belum dihubungkan; menyusul setelah sambungan BPS terbukti berjalan.</li>
          <li>Kurs dan suku bunga: halaman statistik Bank Indonesia tidak dapat diakses dari server.</li>
          <li>Mitra dagang per negara dan data bulanan UN Comtrade: memerlukan kunci gratis <code>COMTRADE_API_KEY</code>.</li>
        </ul>
      </section>
    </div>
  );
}
