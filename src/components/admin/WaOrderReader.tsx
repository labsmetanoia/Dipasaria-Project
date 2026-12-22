"use client";
// Paste → draft → check → place. The draft is plain state here: every line can be changed, added or removed before
// ordering, and prices are worked out with the restaurant's own prices (contract prices and discount included).
import { useMemo, useState, useTransition } from "react";
import Link from "@/components/Link";
import { AlertTriangle, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import type { BusinessAccount, DeliveryArea, PaymentMethod, Product, Settings } from "@/lib/types";
import { quote } from "@/lib/pricing";
import { formatDate, nowJakarta, rupiah } from "@/lib/format";
import { PAYMENT_LABEL, UNIT_LABEL } from "@/lib/config";
import { MAX_MESSAGE, type Draft } from "@/lib/orderReader";
import { placeReadOrderAction, readWaOrderAction } from "@/actions/orderReader";

type Account = BusinessAccount & { payments: PaymentMethod[]; termsBlocked: string | null; balance: number };
type Line = { key: string; source: string; variant_id: string; qty: string; prep_option_id: string; flags: string[] };

const newRef = () => `wa:${crypto.randomUUID()}`;
const num = (s: string) => Number(String(s).replace(",", "."));

export function WaOrderReader({ accounts, initialAccount, products, settings, areas, slots, dates, readerOn, model }: {
  accounts: Account[]; initialAccount: string; products: Product[]; settings: Settings; areas: DeliveryArea[];
  slots: Array<{ id: string; label: string }>; dates: string[]; readerOn: boolean; model: string;
}) {
  const [pending, start] = useTransition();
  const [accountId, setAccountId] = useState(initialAccount);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [date, setDate] = useState(dates[0] ?? "");
  const [slot, setSlot] = useState(slots[0]?.id ?? "");
  const [pay, setPay] = useState<PaymentMethod | "">("");
  const [note, setNote] = useState("");
  const [ref, setRef] = useState(newRef);
  const [err, setErr] = useState<string | null>(null);
  const [cost, setCost] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ id: string; code: string } | null>(null);

  const account = accounts.find((a) => a.id === accountId) ?? null;
  const payments = account?.payments ?? [];
  const payment = pay && payments.includes(pay) ? pay : payments[0] ?? "";
  const options = useMemo(() => products.filter((p) => p.is_active).flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => ({ id: v.id, label: `${p.name} · ${v.label}`, product: p, variant: v }))), [products]);
  const find = (id: string) => options.find((o) => o.id === id);

  const read = () => start(async () => {
    setErr(null); setPlaced(null);
    const r = await readWaOrderAction(accountId, message);
    if (!r.ok) { setErr(r.error); return; }
    const d = r.data.draft;
    setDraft(d);
    setLines(d.lines.map((l, i) => ({ key: `r${i}`, source: l.source, variant_id: l.variant_id ?? "", qty: l.qty === null ? "" : String(l.qty).replace(".", ","), prep_option_id: l.prep_option_id ?? "", flags: l.flags })));
    if (d.delivery_date) setDate(d.delivery_date);
    setNote([d.note, d.slot_hint ? `Jam: ${d.slot_hint}` : ""].filter(Boolean).join(" · "));
    setRef(newRef());
    setCost(`${r.data.tokens.input + r.data.tokens.cached + r.data.tokens.output} token · ±US$${r.data.costUsd.toFixed(3)}`);
  });
  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch, flags: patch.variant_id !== undefined || patch.qty !== undefined ? l.flags.filter((f) => !/belum dikenali|tidak ada di katalog|Jumlah belum jelas/.test(f)) : l.flags } : l)));

  // prices at this restaurant's terms; a line that is not complete is left out of the total and marked
  const ready = lines.filter((l) => find(l.variant_id) && num(l.qty) > 0);
  const q = account && ready.length ? quote({ settings, products, areas, promos: [], account, now: nowJakarta() }, { lines: ready.map((l) => ({ product_id: find(l.variant_id)!.product.id, variant_id: l.variant_id, qty: num(l.qty), prep_option_id: l.prep_option_id || null })), area_id: account.area_id, delivery_date: date }) : null;
  const open = lines.filter((l) => !find(l.variant_id) || !(num(l.qty) > 0));
  // tempo past the credit limit is refused when placing (as at the restaurant's checkout): say so before the tap
  const overLimit = payment === "terms" && q && account?.credit_limit != null && account.balance + q.total > account.credit_limit
    ? `Melebihi batas kredit tempo restoran ini (sisa ${rupiah(Math.max(0, account.credit_limit - account.balance))}). Pilih pembayaran lain atau kurangi pesanan.` : null;

  const place = () => start(async () => {
    setErr(null);
    const r = await placeReadOrderAction(accountId, { lines: ready.map((l) => ({ variant_id: l.variant_id, qty: num(l.qty), prep_option_id: l.prep_option_id || null })), delivery_date: date, slot_id: slot, payment_method: payment as PaymentMethod, note, client_ref: ref });
    if (!r.ok) { setErr(r.error); return; }
    setPlaced({ id: r.data.id, code: r.data.code });
  });
  const reset = () => { setDraft(null); setLines([]); setMessage(""); setNote(""); setPlaced(null); setCost(null); setRef(newRef()); };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="card space-y-3 p-5" data-reader-input>
        <label className="block text-sm font-semibold">Restoran
          <select className="input mt-1" value={accountId} onChange={(e) => { setAccountId(e.target.value); setPay(""); }}>
            <option value="">Pilih restoran…</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.business_name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">Pesan WhatsApp
          <textarea className="input mt-1 font-mono text-sm" rows={9} maxLength={MAX_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={"Pagi pak, buat besok:\nkakap 5 kg disiangi\nudang 40 3 kg\ntelur 2 rak"} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={read} disabled={pending || !readerOn || !accountId || message.trim().length < 3} className="btn-primary text-sm">{pending && !draft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Baca pesanan</button>
          <button type="button" onClick={() => { setDraft({ lines: [], delivery_date: dates[0] ?? null, date_flag: null, slot_hint: "", note: "", not_understood: [] }); setLines([{ key: "m0", source: "", variant_id: "", qty: "", prep_option_id: "", flags: [] }]); }} disabled={!accountId} className="btn-ghost text-sm">Susun manual</button>
        </div>
        <p className="text-xs text-mute">Dibaca oleh Claude ({model}). Pesan dan katalog dikirim ke Anthropic untuk dibaca, tetapi nama dan nomor pelanggan tidak. Biayanya sekitar Rp300–500 per pesan.</p>
        {cost && <p className="text-xs text-mute" data-reader-cost>Biaya pembacaan ini: {cost}</p>}
        {err && <p className="text-sm text-gold-ink" role="alert">{err}</p>}
      </div>

      <div className="card p-5" data-reader-draft>
        {!draft ? <p className="text-sm text-mute">Draf pesanan muncul di sini.</p> : placed ? (
          <div className="space-y-3" role="status">
            <p className="text-lg text-success-600">Pesanan <b>{placed.code}</b> dibuat untuk {account?.business_name}.</p>
            <p className="text-sm text-mute">Restoran menerima kabar “Pesanan diterima” lewat WhatsApp atau notifikasi, dengan tautan untuk memeriksanya.</p>
            <div className="flex gap-2"><Link href={`/admin/pesanan/${placed.id}`} className="btn-secondary text-sm">Buka pesanan</Link><button type="button" onClick={reset} className="btn-ghost text-sm">Baca pesan berikutnya</button></div>
          </div>
        ) : (
          <div className="space-y-3">
            <h2 className="text-lg text-ocean-900">Draf untuk {account?.business_name}</h2>
            <ul className="space-y-2">
              {lines.map((l) => {
                const o = find(l.variant_id);
                const line = q?.lines.find((x) => x.variant.id === l.variant_id);
                return (
                  <li key={l.key} className={`border p-3 ${l.flags.length ? "border-warn-600/40 bg-warn-50" : "border-line"}`} data-draft-line={l.variant_id || "none"}>
                    {l.source && <p className="mb-1 font-mono text-xs text-mute">“{l.source}”</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      <select className="input w-auto min-w-[14rem] flex-1 py-1.5 text-sm" aria-label="Produk" value={l.variant_id} onChange={(e) => set(l.key, { variant_id: e.target.value, prep_option_id: "" })}>
                        <option value="">Pilih produk…</option>
                        {options.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select>
                      <input className="input w-20 py-1.5 text-sm" inputMode="decimal" aria-label="Jumlah" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} />
                      <span className="text-xs text-mute">{o ? UNIT_LABEL[o.variant.unit] ?? o.variant.unit : ""}</span>
                      {o && o.product.prep_options.length > 0 && (
                        <select className="input w-auto py-1.5 text-sm" aria-label="Penyiapan" value={l.prep_option_id} onChange={(e) => set(l.key, { prep_option_id: e.target.value })}>
                          <option value="">Utuh / tanpa penyiapan</option>
                          {o.product.prep_options.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                        </select>
                      )}
                      <span className="ml-auto text-sm font-semibold">{line ? rupiah(line.line_total) : ""}</span>
                      <button type="button" aria-label="Hapus baris" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="p-1 text-mute"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    {l.flags.length > 0 && <ul className="mt-1.5 space-y-0.5 text-xs text-warn-600">{l.flags.map((f, i) => <li key={i} className="flex gap-1"><AlertTriangle className="mt-0.5 h-3 w-3 flex-none" />{f}</li>)}</ul>}
                  </li>
                );
              })}
            </ul>
            <button type="button" onClick={() => setLines((ls) => [...ls, { key: `m${Date.now()}`, source: "", variant_id: "", qty: "", prep_option_id: "", flags: [] }])} className="btn-ghost text-sm"><Plus className="h-4 w-4" /> Tambah baris</button>
            {draft.not_understood.length > 0 && <div className="bg-sand-50 px-3 py-2 text-xs"><b>Tidak dipahami:</b> {draft.not_understood.map((s) => `“${s}”`).join(", ")}</div>}

            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-sm">Tanggal kirim<select className="input mt-1 py-1.5" value={date} onChange={(e) => setDate(e.target.value)}>{dates.map((d) => <option key={d} value={d}>{formatDate(d, "weekday")}</option>)}</select></label>
              <label className="text-sm">Jam pengiriman<select className="input mt-1 py-1.5" value={slot} onChange={(e) => setSlot(e.target.value)}>{slots.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
              <label className="text-sm">Pembayaran<select className="input mt-1 py-1.5" value={payment} onChange={(e) => setPay(e.target.value as PaymentMethod)}>{payments.map((p) => <option key={p} value={p}>{PAYMENT_LABEL[p] ?? p}</option>)}</select></label>
            </div>
            {(account?.termsBlocked || overLimit) && <p className="text-xs text-warn-600" data-terms-blocked><AlertTriangle className="mr-1 inline h-3 w-3" />{account?.termsBlocked ?? overLimit}</p>}
            {draft.date_flag && <p className="text-xs text-warn-600"><AlertTriangle className="mr-1 inline h-3 w-3" />{draft.date_flag}</p>}
            {draft.slot_hint && <p className="text-xs text-mute">Restoran minta jam: “{draft.slot_hint}”. Pilih jam pengiriman yang sesuai.</p>}
            <label className="block text-sm">Catatan untuk pesanan<input className="input mt-1 py-1.5" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>

            <div className="border-t border-line pt-3 text-sm">
              {q && <dl className="space-y-0.5">
                <div className="flex justify-between"><dt className="text-mute">Subtotal{q.has_catch_weight ? " (perkiraan, ditimbang)" : ""}</dt><dd>{rupiah(q.subtotal)}</dd></div>
                <div className="flex justify-between"><dt className="text-mute">Ongkos kirim</dt><dd>{q.delivery_fee ? rupiah(q.delivery_fee) : "Gratis"}</dd></div>
                <div className="flex justify-between font-semibold"><dt>Total</dt><dd data-draft-total>{rupiah(q.total)}</dd></div>
              </dl>}
              {q && !q.min_order_met && <p className="mt-1 text-xs text-warn-600">Di bawah minimal pesanan bisnis {rupiah(q.min_order)}.</p>}
              {q?.errors.length ? <ul className="mt-1 text-xs text-gold-ink">{q.errors.map((e, i) => <li key={i}>{e}</li>)}</ul> : null}
              {open.length > 0 && <p className="mt-1 text-xs text-warn-600">{open.length} baris belum lengkap dan tidak ikut dipesan.</p>}
              <button type="button" onClick={place} disabled={pending || !ready.length || !slot || !payment || !date || Boolean(overLimit)} className="btn-primary mt-3 w-full text-sm">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Buat pesanan (${ready.length} baris)`}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
