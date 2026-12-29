"use client";
// Reference prices set by regulation: add, change, remove. The four Bapanas values come pre-filled.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { IntelReference } from "@/lib/types";
import { deleteReferenceAction, saveReferenceAction } from "@/actions/intel";
import { Field } from "@/components/ui";

const TARGETS = [
  ["sp2kp:30:consumer", "Ikan kembung, harga konsumen (SP2KP)"],
  ["sp2kp:27:consumer", "Daging ayam ras, harga konsumen (SP2KP)"],
  ["sp2kp:25:consumer", "Telur ayam ras, harga konsumen (SP2KP)"],
  ["sp2kp:40:consumer", "Udang basah, harga konsumen (SP2KP)"],
  ["pihps:com_7:producer", "Daging ayam ras, harga produsen (PIHPS, tidak aktif)"],
  ["pihps:com_7:retail_traditional", "Daging ayam ras, pasar tradisional (PIHPS, tidak aktif)"],
  ["pihps:com_10:producer", "Telur ayam ras, harga produsen (PIHPS, tidak aktif)"],
  ["pihps:com_10:retail_traditional", "Telur ayam ras, pasar tradisional (PIHPS, tidak aktif)"],
] as const;
type Draft = { id?: string; name: string; kind: string; value: string; target: string; regulation: string; source_url: string; valid_from: string; note: string };
const EMPTY: Draft = { name: "", kind: "floor", value: "", target: TARGETS[0][0], regulation: "", source_url: "", valid_from: "", note: "" };

export function ReferenceEditor({ refs }: { refs: IntelReference[] }) {
  const router = useRouter();
  const [f, setF] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Draft>) => { setErr(null); setF((x) => (x ? { ...x, ...patch } : x)); };
  const save = () => f && start(async () => { const r = await saveReferenceAction(f); if (r.ok) { setF(null); router.refresh(); } else setErr(r.error); });
  const remove = (r: IntelReference) => start(async () => { if (!confirm(`Hapus harga acuan "${r.name}"?`)) return; const x = await deleteReferenceAction(r.id); if (x.ok) router.refresh(); else setErr(x.error); });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {refs.map((r) => (
          <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-sand-100 px-2 py-0.5 text-xs">
            {r.name}
            <button type="button" disabled={pending} onClick={() => setF({ id: r.id, name: r.name, kind: r.kind, value: String(r.value), target: `${r.source_id}:${r.commodity_key}:${r.level}`, regulation: r.regulation, source_url: r.source_url, valid_from: r.valid_from ?? "", note: r.note })} aria-label={`Ubah ${r.name}`} className="text-mute hover:text-ink"><Pencil className="h-3 w-3" /></button>
            <button type="button" disabled={pending} onClick={() => remove(r)} aria-label={`Hapus ${r.name}`} className="text-mute hover:text-gold-ink"><Trash2 className="h-3 w-3" /></button>
          </span>
        ))}
        <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => setF(f ? null : { ...EMPTY })}><Plus className="h-3 w-3" /> Tambah harga acuan</button>
      </div>
      {f && (
        <div className="space-y-3 border-t border-line pt-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nama harga acuan"><input className="input py-1.5" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Telur ayam ras, harga acuan pembelian di produsen" /></Field>
            <Field label="Jenis"><select className="input py-1.5" value={f.kind} onChange={(e) => set({ kind: e.target.value })}><option value="floor">Batas bawah (pembelian di produsen)</option><option value="ceiling">Batas atas (penjualan di konsumen)</option></select></Field>
            <Field label="Harga acuan (Rp/kg)"><input className="input py-1.5" inputMode="numeric" value={f.value} onChange={(e) => set({ value: e.target.value })} placeholder="26500" /></Field>
            <Field label="Dibandingkan dengan"><select className="input py-1.5" value={f.target} onChange={(e) => set({ target: e.target.value })}>{TARGETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Peraturan"><input className="input py-1.5" value={f.regulation} onChange={(e) => set({ regulation: e.target.value })} placeholder="Peraturan Badan Pangan Nasional No. …" /></Field>
            <Field label="Tautan peraturan (opsional)"><input className="input py-1.5" value={f.source_url} onChange={(e) => set({ source_url: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Berlaku sejak (opsional)"><input type="date" className="input py-1.5" value={f.valid_from} onChange={(e) => set({ valid_from: e.target.value })} /></Field>
            <Field label="Catatan (opsional)"><input className="input py-1.5" value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
          </div>
          <div className="flex gap-2"><button type="button" onClick={save} disabled={pending} className="btn-primary py-2">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan"}</button><button type="button" onClick={() => setF(null)} className="btn-secondary py-2">Batal</button></div>
        </div>
      )}
      {err && <p className="text-sm text-gold-ink" role="alert">{err}</p>}
    </div>
  );
}
