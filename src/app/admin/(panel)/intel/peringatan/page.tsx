// Price alerts: the owner's rules, what fired in the last 30 days, where alerts are sent, and the weekly summary.
import { getRepo } from "@/lib/data";
import { addDays, formatDate } from "@/lib/format";
import { loadIntel } from "@/lib/intel/view";
import { isStale } from "@/lib/intel/signals";
import { ruleText, seriesLabel, weeklySummary } from "@/lib/intel/alerts";
import { sourceInfo } from "@/lib/intel/sources";
import { chatConfigured } from "@/lib/intel/after";
import { AlertsAdmin, type AlertSeriesOption } from "@/components/admin/intel/AlertsAdmin";
import { UpgradeNotice } from "@/components/admin/intel/UpgradeNotice";
import { Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const rank = (group: string) => (group === "Harga produk Anda" ? 0 : group === "Catatan lelang Anda" ? 1 : 2);

export default async function IntelAlertsPage() {
  const repo = await getRepo();
  const d = await loadIntel(repo);
  const [rules, events, all] = await Promise.all([repo.listIntelAlertRules().catch(() => null), repo.listIntelAlertEvents(addDays(d.today, -30)).catch(() => []), repo.listIntelSeries()]);
  // national daily prices, and the owner's own auction notes
  const daily = all.filter((s) => s.cadence === "daily" && s.unit === "Rp/kg" && (s.region_kind === "national" || s.source_id === "manual"));
  const followed = new Set(d.series.map((s) => s.id));
  const recent = await repo.listIntelObservations(daily.map((s) => s.id), addDays(d.today, -10));
  const latest = new Map<string, { as_of: string; value: number }>();
  for (const o of recent) { const cur = latest.get(o.series_id); if (!cur || o.as_of > cur.as_of) latest.set(o.series_id, o); }
  const options: AlertSeriesOption[] = daily
    .map((s) => { const o = latest.get(s.id); const src = sourceInfo(s.source_id); return { id: s.id, label: seriesLabel(s), group: s.source_id === "manual" ? "Catatan lelang Anda" : followed.has(s.id) ? "Harga produk Anda" : `Harga lain (${src?.name ?? s.source_id})`, last: o ? `Harga terakhir ${rp(o.value)}/kg pada ${formatDate(o.as_of, "short")}${isStale(s, o.as_of, d.today) ? " (basi: peringatan tidak muncul dari data basi)" : ""}. Sumber: ${src?.name ?? s.source_id}.` : "Belum ada harga dalam 10 hari terakhir; peringatan baru muncul setelah ada data segar." }; })
    .sort((a, b) => rank(a.group) - rank(b.group) || a.group.localeCompare(b.group, "id") || a.label.localeCompare(b.label, "id"));
  const byId = new Map(all.map((s) => [s.id, s]));
  const rows = (rules ?? []).map((rule) => { const s = byId.get(rule.series_id); return { rule, label: s ? seriesLabel(s) : "Harga yang sudah tidak ada", text: ruleText(rule) }; });
  const chat = chatConfigured();
  const weekly = weeklySummary({ today: d.today, series: d.series, obs: d.obs, events });

  return (
    <div className="space-y-5">
      <section className="card p-4" data-alerts>
        <h2 className="text-ocean-900">Peringatan harga</h2>
        <p className="mt-1 max-w-3xl text-sm text-mute">Pilih satu harga dan syaratnya. Peringatan diperiksa setiap malam setelah data harian selesai diambil (sekitar 18.10 WIB). Ia muncul sekali saat syaratnya terpenuhi, lalu baru bisa muncul lagi setelah harga kembali ke luar syarat. Data basi tidak pernah memunculkan peringatan.</p>
        <div className="mt-3">{rules === null ? <UpgradeNotice file="supabase/upgrade-2026-12-intel-4.sql" /> : <AlertsAdmin options={options} rules={rows} />}</div>
      </section>

      <section className="card p-4" data-alert-events>
        <h2 className="text-ocean-900">Yang muncul dalam 30 hari terakhir</h2>
        {events.length === 0 ? <p className="mt-2 text-sm text-mute">Belum ada peringatan yang muncul.</p> : (
          <ul className="mt-2 divide-y divide-line">
            {events.map((e) => (
              <li key={e.id} className="py-2 text-sm" data-alert-event>
                <p className="font-semibold text-ocean-950">{e.title}</p>
                <p className="text-xs text-ink/80">{e.body} Muncul {formatDate(e.fired_on, "short")}. {e.sent ? <Badge tone="success">Dikirim ke chat</Badge> : <Badge>Hanya di panel ini</Badge>}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-4" data-alert-channel>
        <h2 className="text-ocean-900">Ke mana peringatan dikirim</h2>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-ink/80">
          <li><b>Panel ini:</b> selalu. Setiap peringatan tercatat di daftar di atas.</li>
          <li><b>Chat (Telegram, Slack, atau Discord):</b> {chat ? <Badge tone="success">Aktif</Badge> : <Badge tone="warn">Belum diatur</Badge>} {chat ? "Peringatan baru dan ringkasan mingguan dikirim ke kanal yang sama dengan ringkasan pagi." : "Setelah kanal chat dipilih (langkah 14 di daftar periksa) dan alamatnya dipasang sebagai ALERT_WEBHOOK_URL di Netlify, peringatan baru dan ringkasan mingguan ikut dikirim ke sana."}</li>
          <li><b>WhatsApp:</b> belum, karena nomor WhatsApp resmi belum dipasang.</li>
        </ul>
      </section>

      <section className="card p-4" data-weekly>
        <h2 className="text-ocean-900">Ringkasan mingguan</h2>
        <p className="mt-1 max-w-3xl text-sm text-mute">Disusun dari angka yang tersimpan, tanpa tulisan karangan mesin. Halaman ini selalu menampilkan keadaan terbaru; setiap Senin malam ringkasan ini dikirim ke chat bila kanalnya sudah diatur.</p>
        <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-sand-100 p-3 font-sans text-sm leading-relaxed">{weekly.text}</pre>
      </section>
    </div>
  );
}
