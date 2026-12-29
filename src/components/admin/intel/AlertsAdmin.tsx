"use client";
// Price alerts: add a rule on one daily price, switch it off, remove it, and check all rules now.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import type { IntelAlertKind, IntelAlertRule } from "@/lib/types";
import { checkAlertsNowAction, deleteAlertRuleAction, saveAlertRuleAction, toggleAlertRuleAction } from "@/actions/intel";
import { Badge, Field } from "@/components/ui";

export interface AlertSeriesOption { id: string; label: string; group: string; last: string }
export interface AlertRuleRow { rule: IntelAlertRule; label: string; text: string }

const KINDS: Array<[IntelAlertKind, string]> = [
  ["above", "Harga mencapai batas atas"],
  ["below", "Harga turun sampai batas bawah"],
  ["move", "Harga berubah sekian persen"],
  ["extreme", "Harga tertinggi atau terendah baru"],
  ["unusual", "Pergerakan di luar rentang yang biasa"],
];

export function AlertsAdmin({ options, rules }: { options: AlertSeriesOption[]; rules: AlertRuleRow[] }) {
  const router = useRouter();
  const [seriesId, setSeriesId] = useState(options[0]?.id ?? "");
  const [kind, setKind] = useState<IntelAlertKind>("above");
  const [threshold, setThreshold] = useState("");
  const [windowDays, setWindowDays] = useState("7");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const groups = [...new Set(options.map((o) => o.group))];
  const picked = options.find((o) => o.id === seriesId);
  const pickKind = (k: IntelAlertKind) => { setKind(k); setThreshold(""); setWindowDays(k === "extreme" ? "90" : "7"); setMsg(null); };
  const add = () => start(async () => {
    const r = await saveAlertRuleAction({ series_id: seriesId, kind, threshold, window_days: windowDays });
    if (r.ok) { setThreshold(""); setMsg({ ok: true, text: "Peringatan disimpan. Ia diperiksa setiap kali data harian selesai diambil." }); router.refresh(); } else setMsg({ ok: false, text: r.error });
  });
  const check = () => start(async () => {
    const r = await checkAlertsNowAction();
    setMsg(r.ok ? { ok: true, text: r.data.fired ? `${r.data.fired} peringatan baru muncul.` : `${r.data.checked} peringatan diperiksa, tidak ada yang baru.` } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  const toggle = (row: AlertRuleRow) => start(async () => { const r = await toggleAlertRuleAction(row.rule.id, !row.rule.active); if (r.ok) router.refresh(); else setMsg({ ok: false, text: r.error }); });
  const remove = (row: AlertRuleRow) => start(async () => { if (!confirm(`Hapus peringatan untuk ${row.label}?`)) return; const r = await deleteAlertRuleAction(row.rule.id); if (r.ok) router.refresh(); else setMsg({ ok: false, text: r.error }); });

  return (
    <div className="space-y-4">
      {options.length === 0 ? <p className="text-sm text-mute">Belum ada harga harian untuk diawasi. Buka Sumber data lalu tekan &quot;Ambil data sekarang&quot;.</p> : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Harga yang diawasi">
            <select className="input py-1.5" value={seriesId} onChange={(e) => { setSeriesId(e.target.value); setMsg(null); }}>
              {groups.map((g) => <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>)}
            </select>
          </Field>
          <Field label="Beri tahu saya bila">
            <select className="input py-1.5" value={kind} onChange={(e) => pickKind(e.target.value as IntelAlertKind)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          {(kind === "above" || kind === "below") && <Field label={kind === "above" ? "Batas atas (Rp/kg)" : "Batas bawah (Rp/kg)"}><input className="input py-1.5" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="45000" /></Field>}
          {kind === "move" && <Field label="Perubahan minimal (%)"><input className="input py-1.5" inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="5" /></Field>}
          {kind === "move" && <Field label="Dalam jangka"><select className="input py-1.5" value={windowDays} onChange={(e) => setWindowDays(e.target.value)}><option value="7">7 hari</option><option value="14">14 hari</option><option value="28">28 hari</option></select></Field>}
          {kind === "extreme" && <Field label="Dibandingkan dengan"><select className="input py-1.5" value={windowDays} onChange={(e) => setWindowDays(e.target.value)}><option value="28">28 hari terakhir</option><option value="90">90 hari terakhir</option><option value="365">1 tahun terakhir</option></select></Field>}
          {kind === "unusual" && <p className="self-end text-xs text-mute sm:col-span-1">Muncul bila harga keluar dari rentang yang diproyeksikan seminggu sebelumnya (lihat tab Proyeksi). Perlu sekitar 60 nilai harian.</p>}
          <p className="text-xs text-mute sm:col-span-2" data-alert-last>{picked ? picked.last : ""}</p>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="button" onClick={add} disabled={pending || !seriesId} className="btn-primary py-2">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Plus className="h-4 w-4" /> Tambah peringatan</>}</button>
            <button type="button" onClick={check} disabled={pending || rules.length === 0} className="btn-secondary py-2">Periksa sekarang</button>
          </div>
        </div>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-success-600" : "text-gold-ink"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      {rules.length > 0 && (
        <ul className="divide-y divide-line border-t border-line" data-alert-rules>
          {rules.map((row) => (
            <li key={row.rule.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-alert-rule={row.rule.kind}>
              <span className="min-w-0"><b>{row.label}</b> {row.text} {!row.rule.active ? <Badge>Nonaktif</Badge> : !row.rule.armed ? <Badge tone="warn">Sudah muncul, menunggu harga kembali</Badge> : <Badge tone="success">Aktif</Badge>}</span>
              <span className="flex shrink-0 gap-2">
                <button type="button" disabled={pending} onClick={() => toggle(row)} className="btn-secondary px-2 py-1 text-xs">{row.rule.active ? "Matikan" : "Nyalakan"}</button>
                <button type="button" disabled={pending} onClick={() => remove(row)} aria-label={`Hapus peringatan ${row.label}`} className="btn-secondary px-2 py-1 text-xs"><Trash2 className="h-3.5 w-3.5" /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
