"use client";
// The buyer logs the Muara Baru auction price for a product: stored as a market observation, shown next to the
// official series, never mixed into them.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { addAuctionPriceAction, deleteAuctionPriceAction } from "@/actions/intel";
import { formatDate } from "@/lib/format";

export function AuctionForm({ productId, today, recent }: { productId: string; today: string; recent: Array<{ series_id: string; as_of: string; value: number }> }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [price, setPrice] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    setMsg(null);
    const r = await addAuctionPriceAction({ productId, date, pricePerKg: Number(price.replace(/\D/g, "")) });
    if (r.ok) { setPrice(""); setMsg({ ok: true, text: "Harga lelang tersimpan." }); router.refresh(); } else setMsg({ ok: false, text: r.error });
  });
  const remove = (seriesId: string, asOf: string) => start(async () => { const r = await deleteAuctionPriceAction(seriesId, asOf); if (r.ok) router.refresh(); else setMsg({ ok: false, text: r.error }); });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm"><span className="label">Tanggal lelang</span><input type="date" className="input py-1.5" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="text-sm"><span className="label">Harga lelang (Rp/kg)</span><input className="input w-40 py-1.5" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="85000" /></label>
        <button type="button" onClick={save} disabled={pending || !price} className="btn-primary py-2">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan"}</button>
      </div>
      {msg && <p role="status" className={`text-sm ${msg.ok ? "text-success-600" : "text-gold-ink"}`}>{msg.text}</p>}
      {recent.length > 0 && (
        <ul className="divide-y divide-line text-sm">
          {recent.map((o) => (
            <li key={o.as_of} className="flex items-center justify-between gap-2 py-1.5"><span>{formatDate(o.as_of, "short")}</span><span className="font-semibold">Rp{o.value.toLocaleString("id-ID")}/kg</span><button type="button" onClick={() => remove(o.series_id, o.as_of)} disabled={pending} className="text-mute hover:text-gold-ink" aria-label={`Hapus catatan ${o.as_of}`}><Trash2 className="h-4 w-4" /></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
