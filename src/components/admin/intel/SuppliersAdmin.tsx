"use client";
// Supplier directory: search, filter, add and edit. Each card also shows what Dipasaria's own records say about the
// supplier (purchases in Belanja subuh, certificates in Dokumen pemasok).
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MapPin, Phone, Plus, Trash2 } from "lucide-react";
import type { IntelSupplier, SupplierKind, SupplierStatus } from "@/lib/types";
import { KIND_LABEL, STATUS_LABEL, type SupplierInput, type SupplierStats } from "@/lib/intel/suppliers";
import { deleteSupplierAction, saveSupplierAction } from "@/actions/intel";
import { Badge, Field } from "@/components/ui";
import { formatDate } from "@/lib/format";

export interface SupplierRow extends IntelSupplier { stats: (SupplierStats & { productNames: Record<string, string> }) | null }
type Draft = SupplierInput & { lat: string; lng: string };

const EMPTY: Draft = { name: "", kind: "nelayan", status: "prospect", products: "", province: "", regency: "", address: "", lat: "", lng: "", contact_name: "", phone: "", website: "", capacity: "", certifications: "", notes: "", origin: "manual" };
const STATUS_TONE: Record<SupplierStatus, "success" | "tide" | "warn" | "neutral" | "coral"> = { active: "success", trial: "tide", contacted: "warn", prospect: "neutral", dropped: "coral" };
const toDraft = (s: IntelSupplier): Draft => ({ ...s, lat: s.lat === null ? "" : String(s.lat), lng: s.lng === null ? "" : String(s.lng) });
const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;

export function SuppliersAdmin({ rows, prefill, missing }: { rows: SupplierRow[]; prefill: Partial<Draft> | null; missing: Array<{ name: string; last: string | null; purchases: number }> }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"" | SupplierKind>("");
  const [status, setStatus] = useState<"" | SupplierStatus>("");
  const [adding, setAdding] = useState<Draft | null>(prefill ? { ...EMPTY, ...prefill } : null);
  const [open, setOpen] = useState<string | null>(null);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => (!kind || r.kind === kind) && (!status || r.status === status) && (!needle || [r.name, r.products, r.province, r.regency, r.contact_name, r.notes].some((t) => t.toLowerCase().includes(needle))));
  }, [rows, q, kind, status]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm"><span className="label">Cari</span><input className="input py-1.5" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nama, produk, kota, atau catatan" /></label>
        <label className="text-sm"><span className="label">Jenis</span><select className="input w-auto py-1.5" value={kind} onChange={(e) => setKind(e.target.value as "" | SupplierKind)}><option value="">Semua</option>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-sm"><span className="label">Status</span><select className="input w-auto py-1.5" value={status} onChange={(e) => setStatus(e.target.value as "" | SupplierStatus)}><option value="">Semua</option>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <button type="button" className="btn-primary py-2" onClick={() => setAdding(adding ? null : { ...EMPTY })}><Plus className="h-4 w-4" /> Tambah pemasok</button>
      </div>

      {adding && <div className="card p-4"><h2 className="text-ocean-900">Pemasok baru</h2><SupplierForm initial={adding} onDone={() => setAdding(null)} /></div>}

      {missing.length > 0 && (
        <div className="rounded-lg bg-sand-100 p-3 text-sm" data-missing-suppliers>
          <p className="font-semibold">Pemasok di Belanja subuh atau Dokumen pemasok yang belum ada di direktori</p>
          <ul className="mt-1 flex flex-wrap gap-2">
            {missing.map((m) => <li key={m.name}><button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => setAdding({ ...EMPTY, name: m.name, status: "active", origin: "belanja" })}>+ {m.name}{m.purchases ? ` (${m.purchases} pembelian)` : ""}</button></li>)}
          </ul>
        </div>
      )}

      <p className="text-xs text-mute">{shown.length} dari {rows.length} pemasok</p>
      {rows.length === 0 ? <p className="card p-4 text-sm text-mute">Direktori masih kosong. Tambahkan pemasok yang sudah Anda pakai, lalu calon pemasok: pelabuhan dari halaman Peta, tambak, RPH, atau peternak telur yang ingin Anda hubungi.</p> : (
        <ul className="space-y-2">
          {shown.map((r) => (
            <li key={r.id} className="card p-4" data-supplier={r.name}>
              <button type="button" className="flex w-full flex-wrap items-start justify-between gap-2 text-left" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
                <span className="min-w-0">
                  <span className="font-semibold text-ocean-950">{r.name}</span> <span className="text-xs text-mute">{KIND_LABEL[r.kind]}</span>
                  {r.products && <span className="block text-sm">{r.products}</span>}
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-mute">
                    {(r.regency || r.province) && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{[r.regency, r.province].filter(Boolean).join(", ")}</span>}
                    {r.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{r.contact_name ? `${r.contact_name}, ` : ""}{r.phone}</span>}
                  </span>
                </span>
                <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
              </button>
              {r.stats && (r.stats.purchases > 0 || r.stats.docs.length > 0) && (
                <p className="mt-2 border-t border-line pt-2 text-xs" data-supplier-stats>
                  {r.stats.purchases > 0 && <span><Badge tone="success">Catatan internal</Badge> {r.stats.purchases} pembelian dalam 180 hari, terakhir {r.stats.last ? formatDate(r.stats.last, "short") : "—"}{r.stats.kg ? `, ${r.stats.kg.toLocaleString("id-ID", { maximumFractionDigits: 1 })} kg` : ""}. {r.stats.products.slice(0, 3).map((p) => `${r.stats!.productNames[p.product_id] ?? p.product_id} ${rp(p.avg)}/kg`).join("; ")}{r.stats.products.length ? "." : ""} </span>}
                  {r.stats.docs.map((d, i) => <span key={i} className="ml-1 inline-block"><Badge tone={d.expired ? "coral" : "tide"}>{d.kind === "halal" ? "Halal" : d.kind === "nkv" ? "NKV" : "Dokumen"}{d.valid_until ? ` s.d. ${formatDate(d.valid_until, "short")}` : ""}{d.expired ? " (kedaluwarsa)" : ""}</Badge></span>)}
                </p>
              )}
              {open === r.id && <div className="mt-3 border-t border-line pt-3"><SupplierForm initial={toDraft(r)} onDone={() => setOpen(null)} /></div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SupplierForm({ initial, onDone }: { initial: Draft; onDone: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<Draft>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Draft>) => { setErr(null); setF((x) => ({ ...x, ...patch })); };
  const text = (k: keyof Draft, label: string, hint?: string, placeholder?: string) => <Field label={label} hint={hint}><input className="input py-1.5" value={String(f[k] ?? "")} onChange={(e) => set({ [k]: e.target.value } as Partial<Draft>)} placeholder={placeholder} /></Field>;
  const save = () => start(async () => {
    const r = await saveSupplierAction(f);
    if (r.ok) { router.refresh(); onDone(); } else setErr(r.error);
  });
  const remove = () => start(async () => {
    if (!f.id || !confirm(`Hapus ${f.name} dari direktori? Catatan pembelian dan dokumennya tidak ikut terhapus.`)) return;
    const r = await deleteSupplierAction(f.id);
    if (r.ok) { router.refresh(); onDone(); } else setErr(r.error);
  });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {text("name", "Nama pemasok")}
        <Field label="Jenis"><select className="input py-1.5" value={f.kind} onChange={(e) => set({ kind: e.target.value })}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Status"><select className="input py-1.5" value={f.status} onChange={(e) => set({ status: e.target.value })}>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {text("products", "Produk yang dipasok", undefined, "Kakap merah 1–2 kg, kerapu, cumi")}
        {text("contact_name", "Nama kontak")}
        {text("phone", "Telepon atau WhatsApp", undefined, "0812…")}
        {text("province", "Provinsi")}
        {text("regency", "Kabupaten atau kota")}
        {text("address", "Alamat")}
        {text("website", "Situs (opsional)")}
        {text("lat", "Lintang (opsional)", "Untuk tampil di peta. Contoh −6.105", "-6.105")}
        {text("lng", "Bujur (opsional)", "Contoh 106.803", "106.803")}
        {text("capacity", "Kapasitas dan syarat", undefined, "±300 kg/hari, kirim Senin–Sabtu, minimal 50 kg")}
        {text("certifications", "Sertifikat", "Seperti yang disebut pemasok. Unggah dokumennya di Dokumen pemasok.", "Halal BPJPH ID…, NKV …, SKP …")}
      </div>
      <Field label="Catatan"><textarea className="input" rows={2} value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} placeholder="Mutu, harga yang ditawarkan, hasil uji coba, siapa yang merekomendasikan…" /></Field>
      {err && <p className="text-sm text-gold-ink" role="alert">{err}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={save} disabled={pending} className="btn-primary py-2">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan"}</button>
        <button type="button" onClick={onDone} disabled={pending} className="btn-secondary py-2">Batal</button>
        {f.id && <button type="button" onClick={remove} disabled={pending} className="btn-ghost ml-auto text-sm text-ink/70"><Trash2 className="h-4 w-4" /> Hapus</button>}
      </div>
    </div>
  );
}
