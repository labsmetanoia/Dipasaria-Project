// Who changed what in the back-office: prices, payments, weights, refunds, cancellations, settings and the team.
import Link from "@/components/Link";
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { ACTIVITY_LABEL, ROLE_LABEL, type Role } from "@/lib/roles";
import { addDays, formatDateTime, nowJakarta, rupiah } from "@/lib/format";

export const dynamic = "force-dynamic";

const MONEY = /^(amount|cod|refund|price|price_retail|price_business|cost|total_cost|total_final|credit_limit|fee|value)$/;
const show = (k: string, v: unknown): string => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number" && MONEY.test(k)) return rupiah(v);
  if (typeof v === "boolean") return v ? "ya" : "tidak";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

function Detail({ detail }: { detail: Record<string, unknown> }) {
  const changes = Array.isArray(detail.changes) ? (detail.changes as Array<Record<string, unknown>>) : null;
  if (changes) {
    return <ul className="space-y-0.5">{changes.slice(0, 12).map((c, i) => <li key={i}><b>{String(c.size ?? "")}</b> {Object.entries(c).filter(([k, v]) => k !== "size" && Array.isArray(v) && JSON.stringify(v[0]) !== JSON.stringify(v[1])).map(([k, v]) => `${k.replace("price_", "harga ").replace("cost", "modal")} ${show(k, (v as unknown[])[0])} → ${show(k, (v as unknown[])[1])}`).join(" · ")}</li>)}{changes.length > 12 && <li className="text-mute">… dan {changes.length - 12} lainnya</li>}</ul>;
  }
  const parts = Object.entries(detail).filter(([, v]) => v !== undefined).map(([k, v]) => Array.isArray(v) && v.length === 2 ? `${k}: ${show(k, v[0])} → ${show(k, v[1])}` : `${k}: ${show(k, v)}`);
  return <span>{parts.join(" · ")}</span>;
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ who?: string; days?: string }> }) {
  await requireAdmin();
  const { who, days: d } = await searchParams;
  const days = [1, 7, 30, 90].includes(Number(d)) ? Number(d) : 7;
  const repo = await getRepo();
  const from = new Date(Date.parse(`${addDays(nowJakarta().date, -(days - 1))}T00:00:00+07:00`)).toISOString();
  const [rows, staff] = await Promise.all([repo.listActivity({ from, actorId: who || undefined, limit: 500 }), repo.listStaff()]);
  const people = [{ id: "", name: "Semua orang" }, ...staff.map((s) => ({ id: s.id, name: `${s.name} (${ROLE_LABEL[s.role]})` }))];
  const href = (w: string, n: number) => `/admin/aktivitas?${new URLSearchParams(w ? { who: w, days: String(n) } : { days: String(n) })}`;
  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Akses</p>
        <h1 className="text-2xl text-ocean-900">Aktivitas</h1>
        <p className="max-w-3xl text-sm text-mute">Siapa mengubah apa: harga, pembayaran, penimbangan, pembatalan, pengembalian dana, piutang, pengaturan, dan tim. Catatan ini tidak dapat diubah dari panel.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {[1, 7, 30, 90].map((n) => <Link key={n} href={href(who ?? "", n)} className={`chip ${n === days ? "chip-on" : ""}`}>{n === 1 ? "Hari ini" : `${n} hari`}</Link>)}
        <span className="mx-1 text-mute">·</span>
        {people.map((p) => <Link key={p.id || "all"} href={href(p.id, days)} className={`chip ${(who ?? "") === p.id ? "chip-on" : ""}`}>{p.name}</Link>)}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-sm" data-activity>
          <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="px-4 py-2">Waktu</th><th className="py-2 pr-2">Oleh</th><th className="py-2 pr-2">Perubahan</th><th className="py-2 pr-2">Pada</th><th className="py-2 pr-4">Rincian</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="border-b border-line/60 align-top" data-activity-row={a.action}>
                <td className="whitespace-nowrap px-4 py-2 text-xs">{formatDateTime(a.at)}</td>
                <td className="py-2 pr-2">{a.actor_name} <span className="text-xs text-mute">{ROLE_LABEL[a.role as Role] ?? a.role}</span></td>
                <td className="py-2 pr-2">{ACTIVITY_LABEL[a.action] ?? a.action}</td>
                <td className="py-2 pr-2 font-mono text-xs">{a.target}</td>
                <td className="py-2 pr-4 text-xs text-ink/80"><Detail detail={a.detail} /></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-mute">Belum ada aktivitas pada periode ini.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
