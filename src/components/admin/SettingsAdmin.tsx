"use client";
import { useState, useTransition } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import type { DeliveryArea, DeliverySlot, NotifyChannel, Settings, WaKind } from "@/lib/types";
import { CHANNEL_LABEL, channelFor } from "@/lib/notify/channels";
import { updateSettingsAction, upsertAreaAction, upsertSlotAction } from "@/actions/admin";
import { Field } from "@/components/ui";


const WA_EVENT_LIST: Array<[WaKind, string]> = [["received", "Pesanan diterima"], ["invoice", "Tagihan akhir setelah ditimbang"], ["paid", "Pembayaran diterima"], ["delivering", "Dalam pengiriman"], ["reminder", "Pengingat pembayaran (30 menit sebelum batas)"], ["cancelled", "Pesanan dibatalkan"], ["standing", "Pesanan rutin dibuat (restoran) dan kotak mingguan (rumah tangga)"], ["delivered", "Pesanan sudah diterima (dengan tautan garansi)"], ["claim", "Keputusan laporan garansi"], ["restock", "Produk tersedia lagi (untuk yang minta dikabari)"]];
export function SettingsAdmin({ settings: initial, areas: a0, slots: s0, push = false }: { settings: Settings; areas: DeliveryArea[]; slots: DeliverySlot[]; /** app notifications can be sent (VAPID keys set) */ push?: boolean }) {
  const [s, setS] = useState(initial);
  const [areas, setAreas] = useState(a0);
  const [slots, setSlots] = useState(s0);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });
  const save = () => start(async () => {
    setErr(null);
    const r = await updateSettingsAction(s);
    if (!r.ok) { setErr(r.error); return; }
    setSaved(true); setTimeout(() => setSaved(false), 1500);
  });
  const [areaErr, setAreaErr] = useState<string | null>(null);
  // saves keep what is on screen (a slow reply must not undo typing that happened meanwhile); a refused switch-on is undone
  const saveArea = (a: DeliveryArea) => start(async () => { setAreaErr(null); const r = await upsertAreaAction(a); if (!r.ok) { setAreaErr(r.error); if (a.is_active) setAreas((xs) => xs.map((x) => (x.id === a.id ? { ...x, is_active: false } : x))); } });
  const saveSlot = (sl: DeliverySlot) => start(async () => { const r = await upsertSlotAction(sl); if (r.ok) setSlots((xs) => xs.map((x) => (x.id === sl.id ? r.data : x))); });
  const num = (v: string) => Number(v.replace(/[^\d.]/g, "")) || 0;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="card space-y-4 p-5">
        <h2 className="text-ocean-900">Toko dan pembayaran</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama toko"><input className="input" value={s.store_name} onChange={(e) => set("store_name", e.target.value)} /></Field>
          <Field label="Nomor WhatsApp bisnis" hint="Format 62…"><input className="input" value={s.whatsapp_number} onChange={(e) => set("whatsapp_number", e.target.value)} /></Field>
          <Field label="Bank"><input className="input" value={s.bank_name} onChange={(e) => set("bank_name", e.target.value)} /></Field>
          <Field label="Nomor rekening"><input className="input" value={s.bank_account} onChange={(e) => set("bank_account", e.target.value)} /></Field>
          <Field label="Atas nama"><input className="input" value={s.bank_holder} onChange={(e) => set("bank_holder", e.target.value)} /></Field>
          <Field label="URL gambar QRIS statis" hint="Unggah gambar QRIS dari bank ke Supabase Storage atau layanan penyimpanan gambar, lalu tempelkan tautannya di sini."><input className="input" value={s.qris_image_url ?? ""} onChange={(e) => set("qris_image_url", e.target.value || null)} /></Field>
          <Field label="Instagram"><input className="input" value={s.instagram} onChange={(e) => set("instagram", e.target.value)} /></Field>
          <Field label="Alamat singkat"><input className="input" value={s.address_line} onChange={(e) => set("address_line", e.target.value)} /></Field>
          <Field label="Nama usaha sesuai NPWP" hint="Dicetak di faktur, ringkasan tagihan, dan penawaran harga"><input className="input" value={s.legal_name ?? ""} onChange={(e) => set("legal_name", e.target.value || null)} placeholder="PT …" /></Field>
          <Field label="NPWP usaha (opsional)" hint="15 atau 16 angka"><input className="input" inputMode="numeric" value={s.npwp ?? ""} onChange={(e) => set("npwp", e.target.value || null)} /></Field>
          <Field label="NIB (Nomor Induk Berusaha)" hint="13 angka dari OSS. Ditampilkan di kaki situs dan syarat penjualan"><input className="input" inputMode="numeric" value={s.nib ?? ""} onChange={(e) => set("nib", e.target.value || null)} /></Field>
          <Field label="Alamat usaha lengkap" hint="Ditampilkan di kaki situs dan syarat penjualan. Pembeli dan restoran perlu tahu siapa penjualnya."><input className="input" value={s.legal_address ?? ""} onChange={(e) => set("legal_address", e.target.value || null)} placeholder="Jl. …, Kel. …, Kec. …, Jakarta Utara 14…" /></Field>
        </div>
        <Field label="Pengumuman di toko (opsional)"><input className="input" value={s.announcement ?? ""} onChange={(e) => set("announcement", e.target.value || null)} placeholder="Contoh: Libur Lebaran 30 Maret–2 April. Pesanan dibuka lagi 3 April." /></Field>
      </div>
      <div className="card space-y-4 p-5">
        <h2 className="text-ocean-900">Aturan pesanan</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Batas pesan (WIB)"><input className="input" value={s.cutoff_time} onChange={(e) => set("cutoff_time", e.target.value)} placeholder="20:00" /></Field>
          <Field label="Pesan paling jauh (hari ke depan)"><input className="input" type="number" value={s.max_days_ahead} onChange={(e) => set("max_days_ahead", Number(e.target.value))} /></Field>
          <Field label="Hari tanpa pengiriman" hint="Hari yang ditandai tidak bisa dipilih pelanggan dan ditolak database. Pesanan rutin untuk hari itu juga tidak dibuat. Contoh: Minggu sebagai hari libur.">
            <div className="flex flex-wrap gap-1.5" data-closed-days>
              {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d, k) => {
                const day = k + 1, on = s.closed_weekdays.includes(day);
                return <button key={d} type="button" aria-pressed={on} onClick={() => set("closed_weekdays", on ? s.closed_weekdays.filter((x) => x !== day) : [...s.closed_weekdays, day].sort())} className={`border px-2.5 py-1 text-xs font-semibold ${on ? "border-warn-600 bg-warn-50 text-warn-600 line-through" : "border-line"}`}>{d}</button>;
              })}
            </div>
          </Field>
          <Field label="Batas waktu pembayaran (menit)" hint="Pesanan rumah tangga dengan transfer/QRIS dan total pasti dibatalkan otomatis bila belum dibayar dalam waktu ini, paling lambat pukul 00.00 di hari kirim. Isi 0 agar tidak pernah dibatalkan. Pesanan berisi produk timbang, akun bisnis, COD, dan bayar tempo tidak terpengaruh."><input className="input" type="number" min={0} max={10080} step={15} value={s.payment_window_minutes} onChange={(e) => set("payment_window_minutes", Number(e.target.value))} /></Field>
          <Field label="Target margin harga rumah tangga (%)" hint="Dipakai di Harga hari ini untuk menyarankan harga dari modal pagi ini"><input className="input" type="number" min={0} max={80} step={0.5} value={s.target_margin_retail} onChange={(e) => set("target_margin_retail", Number(e.target.value))} /></Field>
          <Field label="Target margin harga grosir (%)" hint="Juga batas peringatan harga kontrak restoran"><input className="input" type="number" min={0} max={80} step={0.5} value={s.target_margin_business} onChange={(e) => set("target_margin_business", Number(e.target.value))} /></Field>
          <Field label="Cadangan margin harga mingguan (poin %)" hint="Ditambahkan ke target margin grosir untuk saran harga restoran yang tetap sampai Minggu"><input className="input" type="number" min={0} max={20} step={0.5} value={s.price_band_buffer} onChange={(e) => set("price_band_buffer", Number(e.target.value))} /></Field>
          <Field label="Toleransi lewat jatuh tempo (hari)" hint="Bila tagihan tempo restoran lewat jatuh tempo lebih dari sekian hari, restoran itu tidak bisa memesan dengan bayar tempo sampai tagihannya lunas. Transfer, QRIS, dan COD tetap bisa. Batas kredit per restoran diatur di Piutang."><input className="input" type="number" min={0} max={60} value={s.terms_grace_days} onChange={(e) => set("terms_grace_days", Number(e.target.value))} /></Field>
          <Field label="Minimal pesanan rumah tangga"><input className="input" value={s.min_order_retail} onChange={(e) => set("min_order_retail", num(e.target.value))} /></Field>
          <Field label="Minimal pesanan bisnis"><input className="input" value={s.min_order_business} onChange={(e) => set("min_order_business", num(e.target.value))} /></Field>
          <Field label="Gratis ongkos kirim rumah tangga mulai"><input className="input" value={s.free_delivery_retail} onChange={(e) => set("free_delivery_retail", num(e.target.value))} /></Field>
          <Field label="Gratis ongkos kirim bisnis mulai"><input className="input" value={s.free_delivery_business} onChange={(e) => set("free_delivery_business", num(e.target.value))} /></Field>
          <Field label="Cadangan pembelian ikan segar (%)" hint="Rencana bisnis: mulai 5%, sesuaikan dengan data susut Gate A."><input className="input" type="number" value={s.catch_weight_buffer_pct} onChange={(e) => set("catch_weight_buffer_pct", Number(e.target.value))} /></Field>
        </div>
        <fieldset className="border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Kabar otomatis ke pelanggan: WhatsApp atau notifikasi aplikasi</legend>
          <div className="space-y-1.5" data-channels>
            {WA_EVENT_LIST.map(([k, label]) => {
              const on = (s.wa_events ?? []).includes(k);
              return (
                <div key={k} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" className="accent-ocean-950" checked={on} onChange={(e) => set("wa_events", e.target.checked ? [...new Set([...(s.wa_events ?? []), k])] : (s.wa_events ?? []).filter((x) => x !== k))} />{label}</label>
                  {on && (
                    <select className="input w-auto py-1 text-xs" aria-label={`Saluran: ${label}`} value={channelFor(s, k)} onChange={(e) => set("notify_channels", { ...(s.notify_channels ?? {}), [k]: e.target.value as NotifyChannel })}>
                      {(Object.keys(CHANNEL_LABEL) as NotifyChannel[]).map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-mute">Hanya untuk pelanggan yang setuju menerima kabar saat memesan. Tanpa API WhatsApp, pesan menunggu di menu Pesan WA dan bisa dikirim dengan satu ketukan.</p>
          <p className="mt-1 text-xs text-mute">
            Notifikasi aplikasi gratis, tetapi hanya sampai ke pelanggan yang menyalakannya di halaman pesanan atau akun (Android, komputer, dan iPhone bila toko ditambahkan ke Layar Utama). Pilihan “Notifikasi dulu” mengirim WhatsApp bila pelanggan belum menyalakannya. Tagihan, pengingat pembayaran, dan pembatalan sebaiknya tetap lewat WhatsApp.
            {!push && <b className="text-gold-ink"> Notifikasi aplikasi belum aktif: isi VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY (lihat Sistem). Selama belum diisi, semua pesan dikirim lewat WhatsApp.</b>}
          </p>
          <div className="mt-3 max-w-xs"><Field label="Biaya per pesan WhatsApp (Rp, termasuk PPN)" hint="Untuk perkiraan biaya di menu Pesan WA."><input className="input" inputMode="numeric" value={s.wa_cost_idr ?? 396} onChange={(e) => set("wa_cost_idr", num(e.target.value))} /></Field></div>
        </fieldset>
        {err && <p className="text-sm text-gold-ink">{err}</p>}
        <button onClick={save} disabled={pending} className="btn-primary">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <><Check className="h-4 w-4" /> Tersimpan</> : "Simpan pengaturan"}</button>
      </div>

      <div className="card p-5">
        <h2 className="text-ocean-900">Wilayah pengiriman</h2>
        <p className="text-xs text-mute">Tiga sampai lima wilayah dengan ongkos kirim tetap lebih mudah dipahami pelanggan daripada tarif per km.</p>
        <ul className="mt-3 space-y-2">
          {areas.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm" data-area={a.id}>
              <input className="input py-1.5" value={a.name} onChange={(e) => setAreas(areas.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)))} onBlur={() => saveArea(a)} />
              <input className="input w-28 py-1.5 text-right" value={a.fee} onChange={(e) => setAreas(areas.map((x) => (x.id === a.id ? { ...x, fee: num(e.target.value) } : x)))} onBlur={() => saveArea(a)} />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={a.is_active} onChange={(e) => { const na = { ...a, is_active: e.target.checked }; setAreas(areas.map((x) => (x.id === a.id ? na : x))); saveArea(na); }} /> aktif</label>
              {a.drop_address !== null && a.drop_address !== undefined && (
                <input className="input basis-full py-1.5" value={a.drop_address} aria-label={`Alamat gedung ${a.name}`} placeholder="Alamat gedung dan tempat serah terima, mis. Apartemen Gading Nias, lobi Tower A" onChange={(e) => setAreas(areas.map((x) => (x.id === a.id ? { ...x, drop_address: e.target.value } : x)))} onBlur={() => saveArea(a)} />
              )}
            </li>
          ))}
        </ul>
        {areaErr && <p className="mt-2 text-sm text-gold-ink" role="alert">{areaErr}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => { const a: DeliveryArea = { id: `a_${Date.now().toString(36)}`, name: "Wilayah baru", fee: 25000, is_active: false, sort: areas.length + 1, drop_address: null }; setAreas([...areas, a]); saveArea(a); }} className="btn-secondary text-sm"><Plus className="h-4 w-4" /> Tambah wilayah</button>
          <button onClick={() => { const a: DeliveryArea = { id: `a_${Date.now().toString(36)}`, name: "Titik antar: nama gedung", fee: 5000, is_active: false, sort: areas.length + 1, drop_address: "" }; setAreas([...areas, a]); saveArea(a); }} className="btn-secondary text-sm" data-add-drop-point><Plus className="h-4 w-4" /> Tambah titik antar bersama</button>
        </div>
        <p className="mt-2 text-xs text-mute">Titik antar bersama: satu gedung apartemen atau kantor di rute Anda. Pelanggan rumah tangga memilihnya saat memesan dan cukup menulis nomor unit atau nama. Beberapa pesanan diantar sekali jalan ke lobi, dengan ongkos kirim lebih rendah. Isi alamat gedung, lalu aktifkan.</p>
      </div>
      <div className="card p-5">
        <h2 className="text-ocean-900">Jam pengiriman</h2>
        <p className="text-xs text-mute">Kapasitas: jumlah tujuan antar paling banyak yang bisa dilayani satu kendaraan pada jam pengiriman ini.</p>
        <ul className="mt-3 space-y-2">
          {slots.map((sl) => (
            <li key={sl.id} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-2 text-sm sm:grid-cols-[1fr_auto_auto_auto_auto]">
              <input className="input col-span-4 py-1.5 sm:col-span-1" value={sl.label} onChange={(e) => setSlots(slots.map((x) => (x.id === sl.id ? { ...x, label: e.target.value } : x)))} onBlur={() => saveSlot(sl)} />
              <input className="input w-full py-1.5 sm:w-20" value={sl.start_time} onChange={(e) => setSlots(slots.map((x) => (x.id === sl.id ? { ...x, start_time: e.target.value } : x)))} onBlur={() => saveSlot(sl)} />
              <input className="input w-full py-1.5 sm:w-20" value={sl.end_time} onChange={(e) => setSlots(slots.map((x) => (x.id === sl.id ? { ...x, end_time: e.target.value } : x)))} onBlur={() => saveSlot(sl)} />
              <select className="input w-auto py-1.5 text-xs" value={sl.segment} onChange={(e) => { const ns = { ...sl, segment: e.target.value as DeliverySlot["segment"] }; setSlots(slots.map((x) => (x.id === sl.id ? ns : x))); saveSlot(ns); }}><option value="all">Semua</option><option value="retail">Rumah tangga</option><option value="business">Bisnis</option></select>
              <input className="input w-16 py-1.5 text-right" type="number" value={sl.capacity} onChange={(e) => setSlots(slots.map((x) => (x.id === sl.id ? { ...x, capacity: Number(e.target.value) } : x)))} onBlur={() => saveSlot(sl)} />
            </li>
          ))}
        </ul>
        <button onClick={() => { const sl: DeliverySlot = { id: `s_${Date.now().toString(36)}`, label: "Jam pengiriman baru", start_time: "13:00", end_time: "15:00", segment: "all", capacity: 10, is_active: true, sort: slots.length + 1 }; setSlots([...slots, sl]); saveSlot(sl); }} className="btn-secondary mt-3 text-sm"><Plus className="h-4 w-4" /> Tambah jam pengiriman</button>
      </div>
    </div>
  );
}
