"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateSettingsAction } from "@/actions/admin";

export function TransportForm({ value }: { value: number }) {
  const router = useRouter();
  const [v, setV] = useState(String(value));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await updateSettingsAction({ intel_transport_per_kg: Number(v.replace(/\D/g, "")) });
    setMsg(r.ok ? "Tersimpan." : r.error);
    if (r.ok) router.refresh();
  });
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm"><span className="label">Ongkos angkut ke Jakarta (Rp/kg)</span><input className="input w-36 py-1.5" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} /></label>
      <button type="button" onClick={save} disabled={pending} className="btn-secondary py-2">Simpan</button>
      {msg && <span className="text-sm text-mute" role="status">{msg}</span>}
    </div>
  );
}
