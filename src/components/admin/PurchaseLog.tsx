"use client";
// Dawn buying log, per product on the buying list: what was actually bought and paid, and what was left or thrown away.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Trash2 } from "lucide-react";
import type { Purchase } from "@/lib/types";
import { addPurchaseAction, deletePurchaseAction, uploadLotPhotoAction } from "@/actions/admin";
import { shrinkImage } from "@/lib/shrinkImage";
import { rupiah } from "@/lib/format";

const time = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(":", ".") : "");

const KIND: Record<Purchase["kind"], string> = { purchase: "Beli", leftover: "Sisa", waste: "Buang" };

export function PurchaseLog({ date, productId, unit, unitLabel, suggested, entries, suppliers = [] }: { date: string; productId: string; unit: string; unitLabel: string; suggested: number; entries: Purchase[]; /** names already used, offered while typing (they link lots to supplier documents) */ suppliers?: string[] }) {
  const [kind, setKind] = useState<Purchase["kind"]>("purchase");
  const [qty, setQty] = useState(String(suggested).replace(".", ","));
  const [cost, setCost] = useState("");
  const [supplier, setSupplier] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const bought = entries.filter((e) => e.kind === "purchase");
  const boughtQty = bought.reduce((s, e) => s + e.qty, 0);
  const boughtCost = bought.reduce((s, e) => s + e.total_cost, 0);
  const photo = (e: Purchase, f: File) => start(async () => {
    setErr(null);
    const r = await uploadLotPhotoAction(e.id, date, await shrinkImage(f, { maxSide: 1080, maxBytes: 250_000 }));
    if (!r.ok) { setErr(r.error); return; }
    router.refresh();
  });
  const listId = `suppliers-${productId}-${unit}`;
  const save = () => start(async () => {
    setErr(null);
    const r = await addPurchaseAction({ delivery_date: date, product_id: productId, kind, qty: Number(qty.replace(",", ".")), unit, total_cost: kind === "purchase" ? Number(cost || 0) : 0, supplier, note: "" });
    if (!r.ok) { setErr(r.error); return; }
    setCost(""); router.refresh();
  });
  return (
    <div className="no-print">
      {entries.length > 0 && (
        <ul className="mb-2 space-y-0.5 text-xs">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2" data-lot={e.lot_code ?? undefined}><span>{e.lot_code && <b className="mr-1 font-mono text-[11px] text-tide-700">{e.lot_code}</b>}<b>{KIND[e.kind]}</b> {String(e.qty).replace(".", ",")} {unitLabel}{e.kind === "purchase" ? ` · ${rupiah(e.total_cost)} (${rupiah(Math.round(e.total_cost / e.qty))}/${unitLabel})` : ""}{e.supplier ? ` · ${e.supplier}` : ""}{e.bought_at ? ` · ${time(e.bought_at)}` : ""}</span>
              <span className="flex flex-none items-center gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {e.photo_url && <a href={e.photo_url} target="_blank" rel="noreferrer"><img src={e.photo_url} alt={`Foto lot ${e.lot_code}`} className="h-8 w-8 border border-line object-cover" /></a>}
                {e.kind === "purchase" && <label className="cursor-pointer p-1 text-mute hover:text-gold-ink" aria-label={`${e.photo_url ? "Ganti" : "Tambah"} foto lot ${e.lot_code ?? ""}`}><Camera className="h-3.5 w-3.5" /><input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(ev) => { const f = ev.target.files?.[0]; if (f) photo(e, f); }} /></label>}
              <button onClick={() => start(async () => { await deletePurchaseAction(e.id); router.refresh(); })} aria-label="Hapus catatan" className="p-1 text-mute hover:text-gold-ink"><Trash2 className="h-3.5 w-3.5" /></button></span></li>
          ))}
          {bought.length > 1 && <li className="text-mute">Total dibeli {String(boughtQty).replace(".", ",")} {unitLabel} · {rupiah(boughtCost)}</li>}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <select className="input w-auto py-1.5 text-xs" value={kind} onChange={(e) => setKind(e.target.value as Purchase["kind"])} aria-label="Jenis catatan">{(Object.keys(KIND) as Purchase["kind"][]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select>
        <input className="input w-20 py-1.5 text-xs" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} aria-label={`Jumlah (${unitLabel})`} />
        <span className="text-xs text-mute">{unitLabel}</span>
        {kind === "purchase" && <input className="input w-28 py-1.5 text-xs" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d]/g, ""))} placeholder="Total Rp" aria-label="Total bayar (Rp)" />}
        {kind === "purchase" && <input className="input w-28 py-1.5 text-xs" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Pemasok" aria-label="Pemasok" maxLength={80} list={listId} />}
        <datalist id={listId}>{suppliers.map((x) => <option key={x} value={x} />)}</datalist>
        <button disabled={pending} onClick={save} className="btn-secondary px-2.5 py-1.5 text-xs">{pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Catat"}</button>
      </div>
      {err && <p className="mt-1 text-xs text-gold-ink" role="alert">{err}</p>}
    </div>
  );
}
