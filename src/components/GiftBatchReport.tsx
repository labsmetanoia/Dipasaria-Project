// A gift batch: who it went to, when, and whether it arrived. Shown to the company and to the shop.
import type { GiftBatch, Order } from "@/lib/types";
import { formatDate, formatDateTime, rupiah } from "@/lib/format";
import { DELIVERY_STATE } from "@/lib/giftBatchView";

export function GiftBatchReport({ batch, orders, giftLabel, csvHref, admin = false }: { batch: GiftBatch; orders: Order[]; giftLabel: string; csvHref: string; admin?: boolean }) {
  const live = orders.filter((o) => o.status !== "cancelled");
  const arrived = live.filter((o) => o.status === "completed").length;
  const total = live.reduce((s, o) => s + (o.total_final ?? o.total_est), 0);
  const days = [...new Set(live.map((o) => o.delivery_date))].sort();
  return (
    <div className="space-y-4" data-gift-report>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-3"><dt className="text-xs text-mute">Penerima</dt><dd className="text-xl font-bold">{live.length}</dd></div>
        <div className="card p-3"><dt className="text-xs text-mute">Sudah sampai</dt><dd className="text-xl font-bold" data-gift-arrived>{arrived}/{live.length}</dd></div>
        <div className="card p-3"><dt className="text-xs text-mute">Hari pengiriman</dt><dd className="text-sm font-bold">{days.map((d) => formatDate(d, "short")).join(", ") || "—"}</dd></div>
        <div className="card p-3"><dt className="text-xs text-mute">Total tagihan</dt><dd className="text-xl font-bold">{rupiah(total)}</dd><dd className="text-xs text-mute">{batch.payment_method === "terms" ? "bayar tempo, lewat ringkasan tagihan" : batch.paid_at ? `lunas ${formatDateTime(batch.paid_at)}` : "transfer, belum lunas"}</dd></div>
      </dl>
      <p className="text-sm text-ink/80">{giftLabel} · kartu dari <b>{batch.sender_name}</b> · dibuat {formatDateTime(batch.created_at)} oleh {batch.created_by || "—"}</p>
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="px-3 py-2">#</th><th className="py-2 pr-2">Penerima</th><th className="py-2 pr-2">Dikirim</th><th className="py-2 pr-2">Status</th><th className="py-2 pr-3">Diterima</th></tr></thead>
          <tbody>
            {orders.map((o, i) => (
              <tr key={o.id} className="border-b border-line/60 align-top" data-gift-order={o.status}>
                <td className="px-3 py-2 text-xs text-mute">{i + 1}</td>
                <td className="py-2 pr-2"><b>{o.customer_name}</b> <span className="text-xs text-mute">{o.recipient_phone ? `+${o.recipient_phone}` : ""}</span><span className="block text-xs text-mute">{o.address} · {o.area_name.split("(")[0]}</span>{admin && <a href={`/admin/pesanan/${o.id}`} className="text-xs text-gold-ink">{o.code}</a>}</td>
                <td className="py-2 pr-2 text-xs">{formatDate(o.delivery_date, "short")}<span className="block text-mute">{o.slot_label}</span></td>
                <td className="py-2 pr-2 text-xs">{DELIVERY_STATE[o.status] ?? o.status}</td>
                <td className="py-2 pr-3 text-xs">{o.delivered_at ? <>{formatDateTime(o.delivered_at)}{o.delivery_note ? <span className="block text-mute">oleh {o.delivery_note}</span> : null}</> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a href={csvHref} className="btn-secondary text-sm" download>Unduh laporan (CSV)</a>
    </div>
  );
}
