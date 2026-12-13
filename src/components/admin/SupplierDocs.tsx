"use client";
// Supplier documents: upload a certificate (PDF or photo, up to 2 MB) with its supplier, number and validity.
// The supplier name must match the one written on Belanja subuh, so each lot finds its documents.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Trash2 } from "lucide-react";
import type { SupplierDocument } from "@/lib/types";
import { addSupplierDocumentAction, deleteSupplierDocumentAction } from "@/actions/admin";
import { Field } from "@/components/ui";
import { formatDate } from "@/lib/format";

const KIND: Record<SupplierDocument["kind"], string> = { halal: "Sertifikat halal", nkv: "NKV", other: "Lainnya" };

export function SupplierDocs({ docs, suppliers, today }: { docs: Array<SupplierDocument & { href: string }>; suppliers: string[]; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ supplier: "", kind: "halal" as SupplierDocument["kind"], number: "", valid_until: "" });
  const [file, setFile] = useState<File | null>(null);
  const read = (x: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(x); });
  const save = () => start(async () => {
    setErr(null);
    if (!file) { setErr("Pilih file dokumen."); return; }
    if (file.size > 2_000_000) { setErr("File maksimal 2 MB."); return; }
    const r = await addSupplierDocumentAction({ ...f, valid_until: f.valid_until || null, file_name: file.name, dataUrl: await read(file) });
    if (!r.ok) { setErr(r.error); return; }
    setF({ supplier: f.supplier, kind: f.kind, number: "", valid_until: "" }); setFile(null);
    router.refresh();
  });
  return (
    <div className="space-y-5">
      <div className="card space-y-3 p-5" data-doc-form>
        <h2 className="text-lg text-ocean-900">Tambah dokumen</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Pemasok" hint="Sama persis dengan nama di Belanja subuh"><input className="input" list="doc-suppliers" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} maxLength={80} /></Field>
          <datalist id="doc-suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist>
          <Field label="Jenis"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as SupplierDocument["kind"] })}>{(Object.keys(KIND) as SupplierDocument["kind"][]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></Field>
          <Field label="Nomor (opsional)"><input className="input" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} maxLength={80} /></Field>
          <Field label="Berlaku sampai (opsional)"><input className="input" type="date" value={f.valid_until} onChange={(e) => setF({ ...f, valid_until: e.target.value })} /></Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="btn-secondary cursor-pointer text-sm"><FileUp className="h-4 w-4" /> {file ? file.name : "Pilih file (PDF/JPG/PNG, maks. 2 MB)"}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" aria-label="File dokumen" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <button onClick={save} disabled={pending || !f.supplier.trim()} className="btn-primary text-sm">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan dokumen"}</button>
        </div>
        {err && <p className="text-sm text-gold-ink" role="alert">{err}</p>}
      </div>
      <div className="card p-5">
        <h2 className="text-lg text-ocean-900">Dokumen tersimpan</h2>
        {docs.length === 0 ? <p className="mt-2 text-sm text-mute">Belum ada dokumen.</p> : (
          <ul className="mt-2 divide-y divide-line text-sm" data-doc-list>
            {docs.map((d) => {
              const expired = d.valid_until !== null && d.valid_until < today;
              return (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><b>{d.supplier}</b> · {KIND[d.kind]}{d.number ? ` ${d.number}` : ""} · <span className={expired ? "font-bold text-gold-ink" : "text-mute"}>{d.valid_until ? `${expired ? "kedaluwarsa" : "berlaku sampai"} ${formatDate(d.valid_until, "short")} ${d.valid_until.slice(0, 4)}` : "tanpa tanggal berakhir"}</span></span>
                  <span className="flex items-center gap-2">
                    <a href={d.href} target="_blank" rel="noreferrer" className="text-sm font-semibold text-gold-ink underline">Buka</a>
                    <button type="button" aria-label={`Hapus dokumen ${d.supplier}`} onClick={() => start(async () => { if (!confirm("Hapus dokumen ini? Tautannya di faktur tidak berlaku lagi.")) return; await deleteSupplierDocumentAction(d.id); router.refresh(); })} className="p-1 text-mute hover:text-gold-ink"><Trash2 className="h-4 w-4" /></button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
