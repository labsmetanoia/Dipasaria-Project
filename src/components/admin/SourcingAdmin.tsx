"use client";
// Chef's sourcing desk, back-office side: open requests first; answer with an offer (price, date) or a plain no. The
// answer shows on the restaurant's account page; the WhatsApp link sends the same words to the chef.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessageCircle } from "lucide-react";
import { answerSourcingAction } from "@/actions/service";
import { SOURCING_STATUS_LABEL } from "@/lib/sourcing";
import { formatDate, formatDateTime } from "@/lib/format";
import { waTo } from "@/lib/wa";
import type { SourcingRequest, SourcingStatus } from "@/lib/types";

function Row({ r, phone }: { r: SourcingRequest; phone: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [reply, setReply] = useState(r.reply);
  const [err, setErr] = useState<string | null>(null);
  const answer = (status: SourcingStatus) => start(async () => {
    setErr(null);
    const res = await answerSourcingAction(r.id, status, reply);
    if (!res.ok) setErr(res.error); else router.refresh();
  });
  const waText = `Halo ${r.account_name ?? ""}, tentang permintaan "${r.item}${r.qty ? `, ${r.qty}` : ""}": ${reply}`;
  return (
    <li className="card p-4" data-sourcing-admin={r.id}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p><b className="text-ocean-950">{r.item}</b>{r.qty ? <span className="text-mute"> · {r.qty}</span> : null}</p>
        <span className={`text-xs font-bold ${r.status === "open" ? "text-gold-ink" : "text-mute"}`}>{SOURCING_STATUS_LABEL[r.status]}</span>
      </div>
      <p className="text-xs text-mute">{r.account_name} · {formatDateTime(r.created_at)}{r.needed_by ? ` · dibutuhkan ${formatDate(r.needed_by, "short")}` : ""}</p>
      {r.note && <p className="mt-1 text-sm">“{r.note}”</p>}
      <textarea className="input mt-3" rows={2} maxLength={500} value={reply} onChange={(e) => setReply(e.target.value)} aria-label={`Jawaban untuk ${r.item}`} placeholder="Bisa: harga, tanggal kirim, ukuran pasti. Tidak bisa: alasannya dan alternatif bila ada." />
      {err && <p className="mt-1 text-sm text-gold-ink" role="alert">{err}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => answer("offered")} disabled={pending} className="btn-primary text-sm">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Bisa dicarikan"}</button>
        <button type="button" onClick={() => answer("declined")} disabled={pending} className="btn-secondary text-sm">Tidak tersedia</button>
        {r.status !== "open" && r.status !== "closed" && <button type="button" onClick={() => answer("closed")} disabled={pending} className="btn-ghost text-sm">Tandai selesai</button>}
        {phone && reply.trim().length >= 3 && <a href={waTo(phone, waText)} target="_blank" rel="noreferrer" className="btn-ghost text-sm"><MessageCircle className="h-4 w-4" /> Kirim lewat WhatsApp</a>}
      </div>
    </li>
  );
}

export function SourcingAdmin({ requests, phones }: { requests: SourcingRequest[]; phones: Record<string, string> }) {
  const open = requests.filter((r) => r.status === "open");
  const rest = requests.filter((r) => r.status !== "open");
  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 text-lg text-ocean-900">Menunggu jawaban ({open.length})</h2>
        {open.length === 0 ? <p className="text-sm text-mute">Tidak ada permintaan yang menunggu.</p> : <ul className="space-y-3">{open.map((r) => <Row key={r.id} r={r} phone={phones[r.account_id] ?? null} />)}</ul>}
      </section>
      {rest.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg text-ocean-900">Sudah dijawab</h2>
          <ul className="space-y-3">{rest.slice(0, 30).map((r) => <Row key={r.id} r={r} phone={phones[r.account_id] ?? null} />)}</ul>
        </section>
      )}
    </div>
  );
}
