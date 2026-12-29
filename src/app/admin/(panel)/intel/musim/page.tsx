// Seasonal view: each measure by calendar month, one line per year, from the monthly figures the sources publish.
// Panels without data are left out (the PIHPS ones while Bank Indonesia is switched off).
import { ExternalLink } from "lucide-react";
import { getRepo } from "@/lib/data";
import { nowJakarta } from "@/lib/format";
import { intelSeriesId, sourceInfo, CLASS_LABEL } from "@/lib/intel/sources";
import { byMonth, extremes, impliedPrice, monthName, monthlyMean, type YearTable } from "@/lib/intel/season";
import { YearChart } from "@/components/admin/intel/YearChart";
import { ClassBadge } from "@/components/admin/intel/Labels";
import type { IntelDataClass } from "@/lib/types";

export const dynamic = "force-dynamic";

const SINCE = "2024-01-01";
const rp = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}rb` : String(Math.round(v)));
const full = (v: number, unit: string) => (unit === "Rp/kg" ? `Rp${Math.round(v).toLocaleString("id-ID")}/kg` : unit === "ton" ? `${Math.round(v).toLocaleString("id-ID")} ton` : unit === "Rp miliar" ? `Rp${Math.round(v).toLocaleString("id-ID")} miliar` : `${Math.round(v).toLocaleString("id-ID")} ${unit}`);

interface Panel { title: string; unit: string; table: YearTable; source: string; kind: IntelDataClass; note?: string; format: (v: number) => string }

export default async function IntelSeasonPage() {
  const repo = await getRepo();
  const now = nowJakarta();
  const running = { year: Number(now.date.slice(0, 4)), month: Number(now.date.slice(5, 7)) - 1 };
  const id = {
    vol: intelSeriesId("pipp", "landing_volume", "landing_volume", "national", "id", "monthly"),
    val: intelSeriesId("pipp", "landing_value", "landing_value", "national", "id", "monthly"),
    arr: intelSeriesId("pipp", "vessel_arrivals", "vessel_arrivals", "national", "id", "monthly"),
    chickP: intelSeriesId("pihps", "com_7", "producer", "national", "id", "monthly"),
    chickR: intelSeriesId("pihps", "com_7", "retail_traditional", "national", "id", "monthly"),
    eggP: intelSeriesId("pihps", "com_10", "producer", "national", "id", "monthly"),
    eggR: intelSeriesId("pihps", "com_10", "retail_traditional", "national", "id", "monthly"),
    kembung: intelSeriesId("sp2kp", "30", "consumer", "national", "id", "daily"),
    chickC: intelSeriesId("sp2kp", "27", "consumer", "national", "id", "daily"),
    eggC: intelSeriesId("sp2kp", "25", "consumer", "national", "id", "daily"),
    shrimpC: intelSeriesId("sp2kp", "40", "consumer", "national", "id", "daily"),
  };
  const obs = await repo.listIntelObservations(Object.values(id), SINCE);
  const of = (sid: string) => obs.filter((o) => o.series_id === sid);
  const scale = (xs: Array<{ as_of: string; value: number }>, f: number) => xs.map((o) => ({ ...o, value: o.value / f }));
  const panels: Panel[] = [
    { title: "Ikan didaratkan di pelabuhan perikanan", unit: "ton", table: byMonth(scale(of(id.vol), 1000)), source: "pipp", kind: "official", format: (v) => `${Math.round(v / 1000)}rb` },
    { title: "Harga rata-rata ikan didaratkan (nilai ÷ volume)", unit: "Rp/kg", table: byMonth(impliedPrice(of(id.vol), of(id.val))), source: "pipp", kind: "estimate", note: "Dihitung dari nilai dan volume pendaratan PIPP; semua jenis dan ukuran digabung.", format: rp },
    { title: "Kedatangan kapal di pelabuhan perikanan", unit: "kapal", table: byMonth(of(id.arr)), source: "pipp", kind: "official", format: (v) => `${(v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}rb` },
    { title: "Ikan kembung, harga konsumen", unit: "Rp/kg", table: byMonth(monthlyMean(of(id.kembung))), source: "sp2kp", kind: "estimate", note: "Rata-rata bulanan dihitung dari harga harian SP2KP.", format: rp },
    { title: "Udang basah, harga konsumen", unit: "Rp/kg", table: byMonth(monthlyMean(of(id.shrimpC))), source: "sp2kp", kind: "estimate", note: "Rata-rata bulanan dihitung dari harga harian SP2KP.", format: rp },
    { title: "Daging ayam ras, harga konsumen", unit: "Rp/kg", table: byMonth(monthlyMean(of(id.chickC))), source: "sp2kp", kind: "estimate", note: "Rata-rata bulanan dihitung dari harga harian SP2KP.", format: rp },
    { title: "Telur ayam ras, harga konsumen", unit: "Rp/kg", table: byMonth(monthlyMean(of(id.eggC))), source: "sp2kp", kind: "estimate", note: "Rata-rata bulanan dihitung dari harga harian SP2KP.", format: rp },
    { title: "Daging ayam ras, harga produsen", unit: "Rp/kg", table: byMonth(of(id.chickP)), source: "pihps", kind: "official", format: rp },
    { title: "Daging ayam ras, pasar tradisional", unit: "Rp/kg", table: byMonth(of(id.chickR)), source: "pihps", kind: "official", format: rp },
    { title: "Telur ayam ras, harga produsen", unit: "Rp/kg", table: byMonth(of(id.eggP)), source: "pihps", kind: "official", format: rp },
    { title: "Telur ayam ras, pasar tradisional", unit: "Rp/kg", table: byMonth(of(id.eggR)), source: "pihps", kind: "official", format: rp },
  ];
  const any = panels.some((p) => Object.keys(p.table).length > 0);
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-mute">Pola musim: setiap angka per bulan, satu garis per tahun. Gunakan untuk melihat bulan mana pasokan biasanya banyak atau harga biasanya turun. Dua atau tiga tahun data belum cukup untuk memastikan pola, jadi anggap ini petunjuk, bukan ramalan.</p>
      {!any && <p className="card p-4 text-sm text-mute">Belum ada data bulanan. Buka Sumber data lalu tekan &quot;Ambil data sekarang&quot;.</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {panels.filter((p) => Object.keys(p.table).length > 0).map((p) => {
          const src = sourceInfo(p.source);
          const years = Object.keys(p.table).map(Number).sort();
          return (
            <section key={p.title} className="card min-w-0 p-4" data-season-panel>
              <h2 className="text-ocean-900">{p.title}</h2>
              <p className="text-xs text-mute">{p.unit}</p>
              <div className="mt-2"><YearChart table={p.table} format={p.format} running={running} label={`${p.title} per bulan`} /></div>
              <ul className="mt-2 space-y-0.5 text-xs">
                {years.map((y) => { const e = extremes(p.table, y, running); return e ? <li key={y}><b>{y}:</b> terendah {monthName(e.low.month)} ({full(e.low.value, p.unit)}), tertinggi {monthName(e.high.month)} ({full(e.high.value, p.unit)})</li> : null; })}
              </ul>
              <p className="mt-2 text-xs text-mute"><span className="mr-1.5 inline-block" title={CLASS_LABEL[p.kind]}><ClassBadge c={p.kind} /></span>{src?.url ? <a href={src.url} target="_blank" rel="noreferrer" className="underline">{src.name} ({src.publisher}) <ExternalLink className="inline h-3 w-3" /></a> : src?.name}. {p.note ?? ""}</p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
