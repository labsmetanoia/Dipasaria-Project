"use client";
// Packing: choose the lot an order line came from (when its product has several lots that day), and note the core
// temperature at packing and at dispatch. Used on the route sheet and the order page.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Thermometer } from "lucide-react";
import { setItemLotAction, setOrderTempsAction } from "@/actions/admin";

export function LotSelect({ orderId, itemId, value, choices, label }: { orderId: string; itemId: string; value: string | null; choices: Array<{ code: string; note: string }>; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1">
      <select className={`input w-auto py-0.5 text-[11px] ${value ? "" : "border-gold-ink text-gold-ink"}`} value={value ?? ""} disabled={pending} aria-label={`Lot ${label}`}
        onChange={(e) => start(async () => { setErr(null); const r = await setItemLotAction(orderId, itemId, e.target.value || null); if (!r.ok) setErr(r.error); else router.refresh(); })}>
        <option value="">Pilih lot…</option>
        {choices.map((c) => <option key={c.code} value={c.code}>{c.code}{c.note ? ` · ${c.note}` : ""}</option>)}
      </select>
      {pending && <Loader2 className="h-3 w-3 animate-spin" />}
      {err && <span className="text-[11px] text-gold-ink">{err}</span>}
    </span>
  );
}

export function TempInputs({ orderId, packed, dispatch }: { orderId: string; packed: number | null; dispatch: number | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [a, setA] = useState(packed === null ? "" : String(packed).replace(".", ","));
  const [b, setB] = useState(dispatch === null ? "" : String(dispatch).replace(".", ","));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = () => start(async () => { const r = await setOrderTempsAction(orderId, a, b); setMsg(r.ok ? { ok: true, text: "Tersimpan" } : { ok: false, text: r.error }); if (r.ok) router.refresh(); });
  return (
    <div className="no-print mt-2 flex flex-wrap items-center gap-1.5 text-[11px]" data-temps>
      <Thermometer className="h-3.5 w-3.5 text-tide-700" />
      <label className="flex items-center gap-1">Suhu dikemas<input className="input w-14 px-1.5 py-0.5 text-[11px]" inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} aria-label="Suhu saat dikemas (°C)" />°C</label>
      <label className="flex items-center gap-1">berangkat<input className="input w-14 px-1.5 py-0.5 text-[11px]" inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} aria-label="Suhu saat berangkat (°C)" />°C</label>
      <button type="button" onClick={save} disabled={pending} className="btn-secondary px-2 py-0.5 text-[11px]">{pending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Simpan"}</button>
      {msg && <span className={msg.ok ? "text-success-600" : "text-gold-ink"}>{msg.text}</span>}
    </div>
  );
}
