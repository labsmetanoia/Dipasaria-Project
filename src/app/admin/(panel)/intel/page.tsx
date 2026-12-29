import Link from "@/components/Link";
import { getRepo } from "@/lib/data";
import { loadIntel } from "@/lib/intel/view";
import { INTEL_SOURCES } from "@/lib/intel/sources";
import { pihpsEnabled } from "@/lib/intel/pihps";
import { SignalCard } from "@/components/admin/intel/SignalCard";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function IntelSignalsPage() {
  const d = await loadIntel(await getRepo(), { withSignals: true });
  const bySource = INTEL_SOURCES.filter((s) => s.id !== "manual" && (s.id !== "pihps" || pihpsEnabled())).map((s) => {
    const f = d.fetches.filter((x) => x.source_id === s.id);
    const last = f[0];
    const failed = f.filter((x) => x.run_date === d.today && x.status === "error").length;
    return { s, last, failed };
  });
  return (
    <div className="space-y-5">
      <section aria-label="Kesegaran sumber" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {bySource.map(({ s, last, failed }) => (
          <div key={s.id} className="card p-3 text-sm" data-source={s.id}>
            <div className="flex items-center justify-between gap-2"><span className="font-semibold">{s.name}</span>{!last ? <Badge>Belum diambil</Badge> : failed ? <Badge tone="coral">{failed} gagal hari ini</Badge> : <Badge tone="success">Berjalan</Badge>}</div>
            <p className="mt-0.5 text-xs text-mute">{s.publisher}</p>
            <p className="mt-1 text-xs">{last ? `Terakhir diambil ${formatDateTime(last.at)} WIB` : "Belum pernah diambil."}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-ocean-900">Sinyal hari ini ({d.signals.length})</h2>
        {d.signals.length === 0 ? (
          <div className="card p-4 text-sm"><p>Belum ada sinyal. Sinyal muncul bila harga bergerak di luar kisaran biasanya, bila biaya beli jauh dari harga pasar, bila ada selisih harga antarwilayah, atau bila permintaan berubah tajam.</p>{d.fetches.length === 0 && <p className="mt-2">Data belum pernah diambil. Buka <Link href="/admin/intel/sumber" className="font-semibold underline">Sumber data</Link> lalu tekan &quot;Ambil data sekarang&quot;.</p>}</div>
        ) : (
          <div className="space-y-3">{d.signals.map((s) => <SignalCard key={s.id} s={s} />)}</div>
        )}
        {d.notes.length > 0 && (
          <div className="rounded-lg bg-sand-100 p-3 text-xs text-ink/80"><p className="font-semibold">Kenapa beberapa sinyal belum muncul</p><ul className="mt-1 list-disc space-y-0.5 pl-4">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></div>
        )}
      </section>
    </div>
  );
}
