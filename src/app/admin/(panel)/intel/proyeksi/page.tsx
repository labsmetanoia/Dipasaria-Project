// Projections: where each followed daily price is likely to be in 7 days, with the back-test behind it, whether last
// week's range held, and what happened between this month and the next in earlier years.
import { getRepo } from "@/lib/data";
import { addDays, formatDate } from "@/lib/format";
import { loadIntel } from "@/lib/intel/view";
import { HORIZON_DAYS, lookBack, MIN_DIRECTION_TESTS, MIN_POINTS, nextMonthRecord, project } from "@/lib/intel/forecast";
import { ALERT_HISTORY_DAYS, seriesLabel } from "@/lib/intel/alerts";
import { monthName } from "@/lib/intel/season";
import { PIHPS_FOODS } from "@/lib/intel/pihps";
import { ProjectionChart } from "@/components/admin/intel/ProjectionChart";
import { ClassBadge } from "@/components/admin/intel/Labels";
import { Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const pct = (x: number, sign = false) => `${sign && x > 0 ? "+" : ""}${(x * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
const WHY = { short: "riwayat belum cukup", stale: "data terakhir sudah basi", gappy: "data tidak terbit harian", few_tests: "uji coba belum cukup" } as const;

export default async function IntelProjectionPage() {
  const repo = await getRepo();
  const d = await loadIntel(repo);
  const daily = d.series.filter((s) => s.cadence === "daily" && s.region_kind === "national" && s.unit === "Rp/kg").sort((a, b) => a.name.localeCompare(b.name, "id") || a.level.localeCompare(b.level));
  // monthly averages: the followed products' chicken and egg series, and the ten strategic foods
  const foods = await repo.listIntelSeries({ source_id: "pihps", commodity_keys: PIHPS_FOODS.map((f) => f.key) });
  const monthly = [...new Map([...d.series, ...foods].map((s) => [s.id, s])).values()].filter((s) => s.cadence === "monthly" && s.region_kind === "national" && s.unit === "Rp/kg" && (s.level === "producer" || s.level === "retail_traditional")).sort((a, b) => a.name.localeCompare(b.name, "id") || a.level.localeCompare(b.level));
  const [obs, mObs] = await Promise.all([repo.listIntelObservations(daily.map((s) => s.id), addDays(d.today, -ALERT_HISTORY_DAYS)), repo.listIntelObservations(monthly.map((s) => s.id), addDays(d.today, -7 * 366))]);
  const rows = daily.map((s) => { const mine = obs.filter((o) => o.series_id === s.id).sort((a, b) => a.as_of.localeCompare(b.as_of)); return { s, mine, r: project(s, mine, d.today), back: lookBack(s, mine, d.today) }; });
  const ready = rows.filter((x) => x.r.ok), waiting = rows.filter((x) => !x.r.ok);
  const m = Number(d.today.slice(5, 7)) - 1;
  const record = monthly.map((s) => ({ s, rec: nextMonthRecord(mObs.filter((o) => o.series_id === s.id), d.today) })).filter((x) => x.rec.steps.length > 0);
  const years = [...new Set(record.flatMap((x) => x.rec.steps.map((st) => st.from.slice(0, 4))))].sort();

  return (
    <div className="space-y-5">
      <section className="card border-l-4 border-l-ocean-900 p-4 text-sm">
        <h2 className="text-ocean-900">Cara membaca halaman ini</h2>
        <ul className="mt-1 max-w-3xl list-disc space-y-1 pl-4 text-ink/80">
          <li><b>Proyeksi adalah petunjuk untuk diperiksa, bukan kepastian.</b> Ia hanya melihat riwayat harga; cuaca, hari raya, dan kebijakan tidak diketahuinya.</li>
          <li>Beberapa cara hitung sederhana dicoba pada hari-hari yang sudah lewat. Separuh pertama dipakai untuk memilih cara terbaik, separuh kedua untuk mengujinya. Bila tidak ada yang mengalahkan anggapan &quot;harga tetap&quot;, anggapan itulah yang dipakai.</li>
          <li><b>Rentang</b> adalah tempat jatuhnya kira-kira 8 dari 10 hasil pada uji tersebut. Arah &quot;naik&quot; atau &quot;turun&quot; hanya disebut bila seluruh rentang berada di satu sisi harga hari ini, ujinya sudah mencakup setidaknya {MIN_DIRECTION_TESTS} hari, dan arah yang disebut cara itu dulu benar setidaknya 6 dari 10 kali.</li>
        </ul>
      </section>

      <section data-projections>
        <h2 className="text-ocean-900">Proyeksi {HORIZON_DAYS} hari</h2>
        {ready.length === 0 ? <p className="card mt-2 p-4 text-sm text-mute">Belum ada harga dengan riwayat yang cukup ({MIN_POINTS} nilai harian). Proyeksi muncul sendiri setelah data terkumpul.</p> : (
          <div className="mt-2 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {ready.map(({ s, mine, r, back }) => { if (!r.ok) return null; const p = r.p; return (
              <article key={s.id} className="card p-4 text-sm" data-projection={p.direction}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold text-ocean-950">{seriesLabel(s)}</p>
                  {p.direction === "flat" ? <Badge>Tanpa arah yang jelas</Badge> : <Badge tone={p.direction === "up" ? "coral" : "success"}>{p.direction === "up" ? "Cenderung naik" : "Cenderung turun"}</Badge>}
                </div>
                <div className="mt-2"><ProjectionChart points={mine.map((o) => ({ d: o.as_of, v: o.value }))} p={p} /></div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                  <div><dt className="text-xs text-mute">Harga terakhir, {formatDate(p.last.d, "short")}</dt><dd className="font-semibold">{rp(p.last.v)}/kg <span className="ml-1 inline-block align-middle"><ClassBadge c={s.data_class} /></span></dd></div>
                  <div><dt className="text-xs text-mute">Proyeksi {formatDate(p.target, "short")}</dt><dd className="font-semibold">{rp(p.value)}/kg {p.method !== "naive" && <span className="font-normal text-mute">({pct(p.change, true)})</span>} <span className="ml-1 inline-block align-middle"><ClassBadge c="projection" /></span></dd></div>
                  <div className="col-span-2"><dt className="text-xs text-mute">Rentang (kira-kira 8 dari 10 hasil)</dt><dd>{rp(p.low)} sampai {rp(p.high)}</dd></div>
                </dl>
                <p className="mt-2 text-xs text-ink/80">
                  Cara hitung: <b>{p.methodLabel}</b>. Diuji pada {p.tests} hari; galat rata-rata {pct(p.error)}.{" "}
                  {p.method === "naive" ? "Tidak ada cara hitung yang lebih tepat daripada anggapan harga tetap, jadi yang berguna di sini adalah rentangnya." : `Lebih tepat ${pct(p.skill)} daripada anggapan harga tetap (galat ${pct(p.naiveError)}).`}
                  {p.directionCalls > 0 ? ` Arah yang disebutnya benar ${p.directionHits} dari ${p.directionCalls} kali.` : ""}
                  {p.direction === "flat" && (p.low > p.last.v || p.high < p.last.v) ? ` Rentangnya berada di ${p.low > p.last.v ? "atas" : "bawah"} harga hari ini, tetapi arah belum disebut: ${p.tests < MIN_DIRECTION_TESTS ? `ujinya baru ${p.tests} hari (perlu ${MIN_DIRECTION_TESTS}), dan itu bisa jatuh seluruhnya pada satu masa naik atau turun` : "arah yang disebutnya dulu belum cukup sering benar"}.` : ""}
                </p>
                {back && <p className="mt-1 text-xs" data-lookback={back.inside ? "inside" : "outside"}>{back.inside ? <Badge tone="success">Sesuai rentang</Badge> : <Badge tone="coral">Di luar rentang</Badge>} Seminggu lalu ({formatDate(back.madeOn, "short")}) rentangnya {rp(back.low)} sampai {rp(back.high)}; kenyataannya {rp(back.actual)}.{back.inside ? "" : " Pergerakan minggu ini lebih besar daripada biasanya untuk harga ini (melewati tepi rentang lebih dari 0,5%)."}</p>}
              </article>
            ); })}
          </div>
        )}
        {waiting.length > 0 && (
          <div className="card mt-3 p-4 text-sm" data-projection-waiting>
            <p className="font-semibold">Belum bisa diproyeksikan ({waiting.length})</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink/80">
              {waiting.map(({ s, r }) => r.ok ? null : <li key={s.id}>{seriesLabel(s)}: {WHY[r.reason]} ({r.have} dari {r.need} {r.reason === "few_tests" ? "uji" : "nilai"}).</li>)}
            </ul>
            <p className="mt-1 text-xs text-mute">Harga pendaratan ikan baru dikumpulkan sejak Desember 2026, jadi proyeksinya muncul setelah sekitar tiga bulan data harian.</p>
          </div>
        )}
      </section>

      <section className="card p-4" data-month-record>
        <h2 className="text-ocean-900">Catatan musim: dari {monthName(m)} ke {monthName((m + 1) % 12)} pada tahun-tahun sebelumnya</h2>
        <p className="mt-1 max-w-3xl text-sm text-mute">Ini catatan, bukan proyeksi: perubahan rata-rata bulanan dari bulan ini ke bulan depan pada tahun yang datanya ada. Dua atau tiga tahun belum cukup untuk menyebutnya pola.</p>
        {record.length === 0 ? <p className="mt-2 text-sm text-mute">Belum ada riwayat bulanan untuk pasangan bulan ini.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">Harga</th>{years.map((y) => <th key={y} className="py-1 pr-2 text-right">{monthName(m).slice(0, 3)} {y}</th>)}<th className="py-1 text-right">Naik / turun</th></tr></thead>
              <tbody className="divide-y divide-line">
                {record.map(({ s, rec }) => (
                  <tr key={s.id}><td className="py-1.5 pr-2">{seriesLabel(s)}</td>{years.map((y) => { const st = rec.steps.find((x) => x.from.startsWith(y)); return <td key={y} className={`py-1.5 pr-2 text-right ${st ? (st.change > 0.005 ? "text-gold-ink" : st.change < -0.005 ? "text-success-600" : "") : "text-mute"}`}>{st ? pct(st.change, true) : "—"}</td>; })}<td className="py-1.5 text-right">{rec.up} / {rec.down}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-mute"><span className="mr-1.5 inline-block"><ClassBadge c="official" /></span>Dihitung dari rata-rata bulanan PIHPS (Bank Indonesia).</p>
      </section>
    </div>
  );
}
