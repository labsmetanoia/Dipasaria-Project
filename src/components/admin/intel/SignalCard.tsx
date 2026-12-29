import Link from "@/components/Link";
import { ExternalLink } from "lucide-react";
import type { Signal } from "@/lib/intel/signals";
import { formatDate } from "@/lib/format";
import { ClassBadge, ConfidenceBadge, formatValue } from "./Labels";
import { Badge } from "@/components/ui";

const TONE = { opportunity: { label: "Peluang", tone: "success" as const, bar: "border-l-success-600" }, warning: { label: "Perlu diperiksa", tone: "coral" as const, bar: "border-l-gold-ink" }, info: { label: "Informasi", tone: "neutral" as const, bar: "border-l-line" } };

export function SignalCard({ s }: { s: Signal }) {
  const t = TONE[s.tone];
  return (
    <article className={`card border-l-4 p-4 ${t.bar}`} data-signal={s.kind}>
      <div className="flex flex-wrap items-center gap-2"><Badge tone={t.tone}>{t.label}</Badge><ConfidenceBadge c={s.confidence} /></div>
      <p className="mt-2 text-[15px] font-semibold leading-snug text-ocean-950">{s.title}</p>
      <p className="mt-1 text-sm text-ink/80">{s.body}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] text-xs">
          <thead><tr className="border-b border-line text-left text-mute"><th className="py-1 pr-2 font-semibold">Data</th><th className="py-1 pr-2 text-right font-semibold">Nilai</th><th className="py-1 pr-2 font-semibold">Tanggal</th><th className="py-1 font-semibold">Sumber</th></tr></thead>
          <tbody className="divide-y divide-line">
            {s.values.map((v, i) => (
              <tr key={i}>
                <td className="py-1.5 pr-2">{v.label}</td>
                <td className="py-1.5 pr-2 text-right font-semibold">{formatValue(v.value, v.unit)}</td>
                <td className="py-1.5 pr-2 whitespace-nowrap">{v.as_of ? formatDate(v.as_of, "short") : "—"}</td>
                <td className="py-1.5"><span className="mr-1.5 inline-block"><ClassBadge c={v.data_class} /></span>{v.url ? <a href={v.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline">{v.source}<ExternalLink className="h-3 w-3" /></a> : v.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {s.product_id && <p className="mt-2 text-xs"><Link href={`/admin/intel/harga?produk=${s.product_id}`} className="font-semibold text-ocean-900 underline">Lihat semua harga produk ini</Link></p>}
    </article>
  );
}
