"use client";
// Chef's sourcing desk on a restaurant's account page: ask for a species or size outside the range, and read the
// answer here (also sent on WhatsApp by the owner).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PackageSearch } from "lucide-react";
import { requestSourcingAction } from "@/actions/service";
import { SOURCING_STATUS_LABEL, SOURCING_STATUS_LABEL_EN } from "@/lib/sourcing";
import { formatDate } from "@/lib/format";
import type { SourcingRequest } from "@/lib/types";

export function SourcingDesk({ requests, locale, minDate }: { requests: SourcingRequest[]; locale: "id" | "en"; minDate: string }) {
  const en = locale === "en";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [f, setF] = useState({ item: "", qty: "", needed_by: "", note: "" });
  const send = () => start(async () => {
    setMsg(null);
    const r = await requestSourcingAction(f);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setF({ item: "", qty: "", needed_by: "", note: "" });
    setMsg({ ok: true, text: en ? "Sent. We answer the same day, here and on WhatsApp." : "Terkirim. Kami akan menjawab hari ini juga, di halaman ini dan lewat WhatsApp." });
    router.refresh();
  });
  const label = en ? SOURCING_STATUS_LABEL_EN : SOURCING_STATUS_LABEL;
  return (
    <section className="card p-5" data-sourcing-desk>
      <p className="eyebrow"><PackageSearch className="mr-1 inline h-3 w-3" />{en ? "Sourcing desk" : "Minta dicarikan"}</p>
      <h2 className="mt-1 text-[1.5rem] leading-tight">{en ? "Need something outside our range?" : "Butuh jenis atau ukuran di luar katalog?"}</h2>
      <p className="mt-1 text-sm text-mute">{en ? "Tell us the species, size and quantity. We check the auction and our farms and answer the same day with a price, or tell you plainly that we cannot get it." : "Tulis jenis, ukuran, dan jumlahnya. Kami akan mengecek di lelang dan tambak mitra. Hari ini juga kami jawab dengan harganya, atau kami sampaikan terus terang bila tidak bisa mendapatkannya."}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2"><span className="label">{en ? "Species and size" : "Jenis dan ukuran"}</span><input className="input" value={f.item} maxLength={200} onChange={(e) => setF({ ...f, item: e.target.value })} placeholder={en ? "Tiger grouper, 1.5–2 kg each" : "Kerapu macan 1,5–2 kg/ekor"} /></label>
        <label className="block"><span className="label">{en ? "Quantity" : "Jumlah"}</span><input className="input" value={f.qty} maxLength={60} onChange={(e) => setF({ ...f, qty: e.target.value })} placeholder={en ? "3 fish" : "3 ekor"} /></label>
        <label className="block"><span className="label">{en ? "Needed by (optional)" : "Dibutuhkan tanggal (opsional)"}</span><input className="input" type="date" min={minDate} value={f.needed_by} onChange={(e) => setF({ ...f, needed_by: e.target.value })} /></label>
        <label className="block sm:col-span-2"><span className="label">{en ? "Note (optional)" : "Catatan (opsional)"}</span><input className="input" value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={en ? "Live if possible, for a private dinner" : "Kalau bisa masih hidup, untuk acara privat"} /></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={send} disabled={pending || f.item.trim().length < 3} className="btn-primary text-sm">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : en ? "Send request" : "Kirim permintaan"}</button>
        {msg && <p className={`text-sm ${msg.ok ? "text-success-600" : "text-gold-ink"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </div>
      {requests.length > 0 && (
        <ul className="mt-5 divide-y divide-line border-t border-line text-sm">
          {requests.map((r) => (
            <li key={r.id} className="py-3" data-sourcing-request={r.status}>
              <p className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-ocean-950">{r.item}{r.qty ? ` · ${r.qty}` : ""}</b><span className={`text-xs font-bold ${r.status === "offered" ? "text-success-600" : r.status === "declined" ? "text-gold-ink" : "text-mute"}`}>{label[r.status]}</span></p>
              <p className="text-xs text-mute">{formatDate(r.created_at.slice(0, 10), "short", locale)}{r.needed_by ? ` · ${en ? "for" : "untuk"} ${formatDate(r.needed_by, "short", locale)}` : ""}</p>
              {r.reply && <p className="mt-1 bg-sand-50 px-3 py-2" data-sourcing-reply>{r.reply}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
