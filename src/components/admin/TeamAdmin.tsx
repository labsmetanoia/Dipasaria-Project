"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { saveStaffAction } from "@/actions/staff";
import { ROLE_LABEL } from "@/lib/roles";
import { formatDateTime } from "@/lib/format";
import type { StaffMember, StaffRole } from "@/lib/types";

type Draft = { id?: string; name: string; phone: string; role: StaffRole; active: boolean };
const EMPTY: Draft = { name: "", phone: "", role: "packer", active: true };
const ROLES: StaffRole[] = ["packer", "driver", "finance"];

export function TeamAdmin({ staff }: { staff: StaffMember[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = (d: Draft, done?: string) => start(async () => {
    setMsg(null);
    const r = await saveStaffAction(d);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setMsg({ ok: true, text: done ?? `${r.data.name} disimpan.` });
    setDraft(null);
    router.refresh();
  });

  return (
    <div className="card p-5" data-team>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg text-ocean-900">Anggota tim</h2>
        {!draft && <button type="button" className="btn-primary text-sm" onClick={() => { setMsg(null); setDraft({ ...EMPTY }); }}><Plus className="h-4 w-4" /> Tambah anggota</button>}
      </div>
      {draft && (
        <form onSubmit={(e) => { e.preventDefault(); save(draft); }} className="mt-4 grid gap-3 border border-line bg-sand-50 p-4 md:grid-cols-[1fr_1fr_auto_auto]" data-team-form>
          <label className="text-sm">Nama<input className="input mt-1" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required maxLength={60} /></label>
          <label className="text-sm">Nomor WhatsApp<input className="input mt-1" inputMode="tel" placeholder="0812…" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} required /></label>
          <label className="text-sm">Peran<select className="input mt-1" value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as StaffRole })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
          <div className="flex items-end gap-2">
            <button className="btn-primary text-sm" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan"}</button>
            <button type="button" className="btn-ghost text-sm" onClick={() => setDraft(null)}>Batal</button>
          </div>
        </form>
      )}
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-success-600" : "text-gold-ink"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      {staff.length === 0 ? <p className="mt-4 text-sm text-mute">Belum ada anggota tim. Hanya Anda yang dapat masuk ke panel.</p> : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-2 pr-2">Nama</th><th className="py-2 pr-2">WhatsApp</th><th className="py-2 pr-2">Peran</th><th className="py-2 pr-2">Terakhir masuk</th><th className="py-2" /></tr></thead>
            <tbody>
              {staff.map((m) => (
                <tr key={m.id} className={`border-b border-line/60 ${m.active ? "" : "text-mute"}`} data-staff-row={m.phone}>
                  <td className="py-2 pr-2 font-medium">{m.name}{!m.active && <span className="ml-1 text-xs">(nonaktif)</span>}</td>
                  <td className="py-2 pr-2">+{m.phone}</td>
                  <td className="py-2 pr-2">{ROLE_LABEL[m.role]}</td>
                  <td className="py-2 pr-2 text-xs">{m.last_login_at ? `${formatDateTime(m.last_login_at)} WIB` : "belum pernah"}</td>
                  <td className="py-2 text-right">
                    <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => { setMsg(null); setDraft({ id: m.id, name: m.name, phone: m.phone, role: m.role, active: m.active }); }}>Ubah</button>
                    <button type="button" className="btn-ghost px-2 py-1 text-xs" disabled={pending} onClick={() => { if (m.active && !confirm(`Nonaktifkan ${m.name}? Ia langsung keluar dari panel.`)) return; save({ id: m.id, name: m.name, phone: m.phone, role: m.role, active: !m.active }, m.active ? `${m.name} dinonaktifkan.` : `${m.name} aktif lagi.`); }}>{m.active ? "Nonaktifkan" : "Aktifkan"}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
