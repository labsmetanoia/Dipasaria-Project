"use client";
// One gift to many recipients: choose the gift and the card, paste the recipient list from a spreadsheet, check it,
// send. Used by the company on its account and by the shop on its behalf (with an account picker).
import { useState, useTransition } from "react";
import Link from "@/components/Link";
import { AlertTriangle, CheckCircle2, Download, Gift, Loader2, Upload } from "lucide-react";
import { placeGiftBatchAction, previewGiftBatchAction } from "@/actions/giftBatch";
import { formatDate, rupiah } from "@/lib/format";
import { SAMPLE_SHEET, DEFAULT_PER_DAY, MAX_RECIPIENTS } from "@/lib/giftBatch";
import type { GiftBatchPlan } from "@/lib/giftBatchServer";

export interface GiftOption { variant_id: string; label: string; min_qty: number; prep: Array<{ id: string; label: string }>; seasonal: string | null }

const newRef = () => `gb:${crypto.randomUUID()}`;

export function GiftBatchForm({ options, accounts, defaultSender, reportBase }: {
  options: GiftOption[];
  /** the shop's version: choose the company */
  accounts?: Array<{ id: string; name: string }>;
  defaultSender: string;
  /** where a placed batch's report lives: `${reportBase}/${id}` */
  reportBase: string;
}) {
  const [pending, start] = useTransition();
  const [accountId, setAccountId] = useState(accounts?.[0]?.id ?? "");
  const [variant, setVariant] = useState(options[0]?.variant_id ?? "");
  const opt = options.find((o) => o.variant_id === variant);
  const [prep, setPrep] = useState("");
  const [qty, setQty] = useState(String(opt?.min_qty ?? 1));
  const [sender, setSender] = useState(defaultSender);
  const [card, setCard] = useState("");
  const [sheet, setSheet] = useState("");
  const [perDay, setPerDay] = useState(String(DEFAULT_PER_DAY));
  const [fromDay, setFromDay] = useState("");
  const [pay, setPay] = useState<"terms" | "transfer">("terms");
  const [plan, setPlan] = useState<GiftBatchPlan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ref, setRef] = useState(newRef);
  const [placed, setPlaced] = useState<{ id: string; code: string } | null>(null);

  const input = () => ({ sheet, variant_id: variant, prep_option_id: prep || null, qty: Number(qty.replace(",", ".")) || 1, sender_name: sender, card_default: card, payment_method: plan && !plan.payments.includes(pay) ? "transfer" as const : pay, per_day: Number(perDay) || DEFAULT_PER_DAY, from_day: fromDay || null, client_ref: ref });
  const check = () => start(async () => {
    setErr(null); setPlaced(null);
    const r = await previewGiftBatchAction(input(), accounts ? accountId : null);
    if (!r.ok) { setErr(r.error); return; }
    setPlan(r.data);
    if (!r.data.payments.includes(pay)) setPay(r.data.payments[0]);
  });
  const send = () => start(async () => {
    setErr(null);
    const r = await placeGiftBatchAction(input(), accounts ? accountId : null);
    if (!r.ok) { setErr(r.error); return; }
    setPlaced({ id: r.data.id, code: r.data.code }); setRef(newRef());
  });
  const readFile = (f: File | undefined) => {
    if (!f) return;
    if (!/\.(csv|txt|tsv)$/i.test(f.name)) { setErr("Unggah file CSV. Di Excel, pilih File → Save As → CSV. Atau salin semua baris, lalu tempel di kotak Daftar penerima."); return; }
    f.text().then((t) => { setSheet(t); setPlan(null); });
  };
  const changed = () => setPlan(null);
  const bad = plan?.recipients.filter((r) => r.errors.length) ?? [];

  if (placed) {
    return (
      <div className="card space-y-3 p-6" role="status" data-gift-placed>
        <p className="flex items-center gap-2 text-lg text-success-600"><CheckCircle2 className="h-5 w-5" /> Kiriman hadiah <b>{placed.code}</b> dibuat untuk {plan?.ok} penerima.</p>
        <p className="text-sm text-ink/80">Setiap penerima mendapat pesanan hadiah sendiri dengan kartu ucapan, tanpa nota harga. Laporan pengiriman per alamat ada di halaman kiriman.</p>
        <div className="flex flex-wrap gap-2"><Link href={`${reportBase}/${placed.id}`} className="btn-primary text-sm">Lihat kiriman dan laporan</Link><button type="button" onClick={() => { setPlaced(null); setPlan(null); setSheet(""); }} className="btn-ghost text-sm">Buat kiriman lain</button></div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-gift-form>
      <div className="card grid gap-4 p-5 md:grid-cols-2">
        {accounts && (
          <label className="text-sm font-semibold md:col-span-2">Perusahaan
            <select className="input mt-1" value={accountId} onChange={(e) => { setAccountId(e.target.value); changed(); }}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
        )}
        <label className="text-sm font-semibold">Hadiah
          <select className="input mt-1" value={variant} onChange={(e) => { setVariant(e.target.value); setPrep(""); setQty(String(options.find((o) => o.variant_id === e.target.value)?.min_qty ?? 1)); changed(); }}>
            {options.map((o) => <option key={o.variant_id} value={o.variant_id}>{o.label}{o.seasonal ? ` · ${o.seasonal}` : ""}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">Jumlah per penerima<input className="input mt-1" inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); changed(); }} /></label>
          {opt && opt.prep.length > 0 ? (
            <label className="text-sm font-semibold">Penyiapan<select className="input mt-1" value={prep} onChange={(e) => { setPrep(e.target.value); changed(); }}><option value="">Utuh</option>{opt.prep.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          ) : <span />}
        </div>
        <label className="text-sm font-semibold">Nama pengirim di kartu<input className="input mt-1" maxLength={60} value={sender} onChange={(e) => { setSender(e.target.value); changed(); }} /></label>
        <label className="text-sm font-semibold">Ucapan di kartu (untuk penerima yang tidak punya ucapan sendiri)<textarea className="input mt-1" rows={2} maxLength={300} value={card} onChange={(e) => { setCard(e.target.value); changed(); }} placeholder="Selamat Hari Raya Idulfitri, mohon maaf lahir dan batin." /></label>
        <label className="text-sm font-semibold">Paling banyak per hari<input className="input mt-1" inputMode="numeric" value={perDay} onChange={(e) => { setPerDay(e.target.value.replace(/\D/g, "")); changed(); }} /><span className="mt-0.5 block text-xs font-normal text-mute">Bila penerima lebih banyak dari angka ini, pengiriman dibagi ke beberapa hari.</span></label>
        <label className="text-sm font-semibold">Mulai kirim (opsional)<input className="input mt-1" type="date" value={fromDay} onChange={(e) => { setFromDay(e.target.value); changed(); }} /><span className="mt-0.5 block text-xs font-normal text-mute">Kosongkan agar dikirim pada hari pengiriman terdekat.</span></label>
      </div>

      <div className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg text-ocean-900">Daftar penerima</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <a className="btn-ghost text-sm" href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE_SHEET)}`} download="contoh-daftar-penerima.csv"><Download className="h-4 w-4" /> Contoh CSV</a>
            <label className="btn-secondary cursor-pointer text-sm"><Upload className="h-4 w-4" /> Unggah CSV<input type="file" accept=".csv,.txt,.tsv,text/csv" className="sr-only" onChange={(e) => readFile(e.target.files?.[0])} /></label>
          </div>
        </div>
        <p className="text-xs text-mute">Salin baris dari Excel atau Google Sheets, termasuk judul kolom, lalu tempel di sini. Kolom wajib: <b>nama, telepon, alamat, wilayah</b>. Kolom tambahan bila perlu: <b>kartu</b> (ucapan khusus), <b>tanggal</b> (25/03/2027), dan <b>catatan</b> untuk kurir. Maksimal {MAX_RECIPIENTS} penerima.</p>
        <textarea className="input font-mono text-xs" rows={8} aria-label="Daftar penerima" value={sheet} onChange={(e) => { setSheet(e.target.value); changed(); }} placeholder={"nama\ttelepon\talamat\twilayah\tkartu\nIbu Ratna\t0812 3456 7890\tJl. Kemang Raya 12\tJakarta Selatan\tSelamat Hari Raya"} />
        <button type="button" onClick={check} disabled={pending || !sheet.trim() || (accounts && !accountId)} className="btn-primary text-sm">{pending && !plan ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Periksa daftar</button>
      </div>

      {err && <p className="bg-coral-50 px-4 py-3 text-sm text-gold-ink" role="alert">{err}</p>}

      {plan && (
        <div className="card space-y-3 p-5" data-gift-plan>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg text-ocean-900">{plan.ok} penerima siap{bad.length ? `, ${bad.length} perlu diperbaiki` : ""}</h2>
            <p className="text-sm">Total {rupiah(plan.total)} <span className="text-xs text-mute">(termasuk ongkos kirim per alamat)</span></p>
          </div>
          {plan.errors.map((e, i) => <p key={i} className="text-sm text-gold-ink">{e}</p>)}
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="sticky top-0 bg-white"><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1.5 pr-2">#</th><th className="py-1.5 pr-2">Penerima</th><th className="py-1.5 pr-2">Wilayah</th><th className="py-1.5 pr-2">Kirim</th><th className="py-1.5 pr-2 text-right">Biaya</th></tr></thead>
              <tbody>
                {plan.recipients.map((r) => (
                  <tr key={r.row} className={`border-b border-line/60 align-top ${r.errors.length ? "bg-coral-50" : ""}`} data-gift-row={r.errors.length ? "bad" : "ok"}>
                    <td className="py-1.5 pr-2 text-xs text-mute">{r.row}</td>
                    <td className="py-1.5 pr-2"><b>{r.name || "—"}</b> <span className="text-xs text-mute">+{r.phone}</span><span className="block text-xs text-mute">{r.address}</span>
                      {r.errors.map((e, i) => <span key={i} className="block text-xs text-gold-ink"><AlertTriangle className="mr-1 inline h-3 w-3" />{e}</span>)}
                      {r.warnings.map((w, i) => <span key={`w${i}`} className="block text-xs text-warn-600">{w}</span>)}</td>
                    <td className="py-1.5 pr-2 text-xs">{r.area_name.split("(")[0] || "—"}</td>
                    <td className="py-1.5 pr-2 text-xs">{r.delivery_date ? `${formatDate(r.delivery_date, "short")} · ${plan.slots.find((s) => s.id === r.slot_id)?.label ?? ""}` : "—"}</td>
                    <td className="py-1.5 pr-2 text-right text-xs">{r.total ? rupiah(r.total) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
            <label className="text-sm font-semibold">Pembayaran
              <select className="input mt-1 w-auto" value={plan.payments.includes(pay) ? pay : plan.payments[0]} onChange={(e) => setPay(e.target.value as "terms" | "transfer")}>
                {plan.payments.map((p) => <option key={p} value={p}>{p === "terms" ? "Bayar tempo (satu tagihan)" : "Transfer bank, sekali untuk semua penerima"}</option>)}
              </select>
            </label>
            <button type="button" onClick={send} disabled={pending || plan.errors.length > 0 || bad.length > 0 || plan.ok === 0} className="btn-primary text-sm">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />} Kirim hadiah ke {plan.ok} penerima</button>
          </div>
          {plan.termsBlocked && <p className="text-xs text-mute">{plan.termsBlocked}</p>}
          {bad.length > 0 && <p className="text-xs text-gold-ink">Perbaiki baris yang ditandai di spreadsheet atau di kotak di atas, lalu periksa lagi. Kiriman hanya dibuat bila semua baris sudah benar.</p>}
        </div>
      )}
    </div>
  );
}
