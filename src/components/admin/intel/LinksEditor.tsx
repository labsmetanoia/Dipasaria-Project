"use client";
// Which outside commodity each product is compared with. Suggestions (from the scientific name) are marked until saved.
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { saveIntelLinksAction } from "@/actions/intel";
import { Badge } from "@/components/ui";

type L = { source_id: string; commodity_key: string; label: string };
export interface LinkRow { id: string; name: string; links: L[]; suggested: boolean }
export interface Option { source_id: string; commodity_key: string; label: string }

export function LinksEditor({ rows, options }: { rows: LinkRow[]; options: Option[] }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  return (
    <div className="space-y-3">
      <input className="input max-w-xs py-1.5" placeholder="Cari produk" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari produk" />
      <ul className="divide-y divide-line">{shown.map((r) => <Row key={r.id} r={r} options={options} />)}</ul>
    </div>
  );
}

function Row({ r, options }: { r: LinkRow; options: Option[] }) {
  const router = useRouter();
  const [links, setLinks] = useState<L[]>(r.links);
  const [add, setAdd] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (next: L[]) => start(async () => {
    setMsg(null);
    const res = await saveIntelLinksAction(r.id, next);
    if (res.ok) { setLinks(next); router.refresh(); } else setMsg(res.error);
  });
  const SRC: Record<string, string> = { pipp: "PIPP", pihps: "PIHPS", sp2kp: "SP2KP" };
  return (
    <li className="py-2.5" data-link-row={r.id}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{r.name}</span>
        {r.suggested && links.length > 0 && <Badge tone="warn">Saran otomatis</Badge>}
        {links.length === 0 && <span className="text-xs text-mute">Belum terhubung</span>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        {links.map((l) => (
          <span key={`${l.source_id}:${l.commodity_key}`} className="inline-flex items-center gap-1 rounded-full bg-sand-100 px-2 py-0.5 text-xs">
            {SRC[l.source_id] ?? l.source_id}: {l.label || l.commodity_key}
            <button type="button" disabled={pending} onClick={() => save(links.filter((x) => x !== l))} aria-label={`Lepas ${l.label}`} className="text-mute hover:text-gold-ink">×</button>
          </span>
        ))}
        <select className="input w-auto max-w-[16rem] py-1 text-xs" value={add} onChange={(e) => setAdd(e.target.value)} aria-label={`Tambah sumber untuk ${r.name}`}>
          <option value="">Tambah sumber…</option>
          {options.map((o) => <option key={`${o.source_id}:${o.commodity_key}`} value={`${o.source_id}:${o.commodity_key}`}>{SRC[o.source_id]}: {o.label}</option>)}
        </select>
        <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={pending || !add} onClick={() => { const o = options.find((x) => `${x.source_id}:${x.commodity_key}` === add); if (o) { save([...links, o]); setAdd(""); } }}>Tambah</button>
        {r.suggested && links.length > 0 && <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={pending} onClick={() => save(links)}>Simpan saran</button>}
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
      </div>
      {msg && <p className="mt-1 text-xs text-gold-ink" role="alert">{msg}</p>}
    </li>
  );
}
