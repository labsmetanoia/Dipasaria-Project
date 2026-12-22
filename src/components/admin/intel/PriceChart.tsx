"use client";
// Price levels for one product over time, one line per series (landing, producer, wholesale, consumer, Dipasaria's own
// cost and price). Drawn as plain SVG: no chart library, nothing loaded from outside.
import { useState } from "react";

export interface ChartSeries { id: string; label: string; points: Array<{ d: string; v: number }>; dashed?: boolean }

const COLORS = ["#0b4f6c", "#c2410c", "#15803d", "#7c3aed", "#b45309", "#0e7490", "#be123c", "#4d7c0f"];
const W = 720, H = 280, L = 64, R = 16, T = 16, B = 32;
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);
const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const short = (d: string) => `${Number(d.slice(8))} ${MON.at(Number(d.slice(5, 7)) - 1)}`;

function niceTicks(lo: number, hi: number, n = 4): number[] {
  const span = hi - lo || hi || 1;
  const step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(v); if (v >= hi || out.length > 12) break; }
  return out;
}

export function PriceChart({ series }: { series: ChartSeries[] }) {
  const [hide, setHide] = useState<Set<string>>(new Set());
  const shown = series.filter((s) => !hide.has(s.id) && s.points.length);
  const all = shown.flatMap((s) => s.points);
  if (series.every((s) => s.points.length === 0)) return <p className="text-sm text-mute">Belum ada harga untuk produk ini.</p>;
  const x0 = all.length ? Math.min(...all.map((p) => t(p.d))) : 0, x1 = all.length ? Math.max(...all.map((p) => t(p.d))) : 1;
  const vals = all.map((p) => p.v);
  const ticks = niceTicks(vals.length ? Math.min(...vals) * 0.95 : 0, vals.length ? Math.max(...vals) * 1.05 : 1);
  const y0 = ticks[0], y1 = ticks.at(-1)!;
  const X = (d: string) => L + ((t(d) - x0) / Math.max(x1 - x0, 864e5)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - y0) / Math.max(y1 - y0, 1)) * (H - T - B);
  const days = Math.round((x1 - x0) / 864e5);
  const xTicks = Array.from({ length: 5 }, (_, i) => new Date(x0 + ((x1 - x0) * i) / 4).toISOString().slice(0, 10));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Grafik harga per tingkat pasar">
        {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#e5e7eb" /><text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="#6b7280">{v >= 1000 ? `${(v / 1000).toLocaleString("id-ID")}rb` : v}</text></g>)}
        {days > 0 && xTicks.map((d, i) => <text key={i} x={X(d)} y={H - 10} textAnchor="middle" fontSize="11" fill="#6b7280">{short(d)}</text>)}
        {shown.map((s) => {
          const c = COLORS[series.indexOf(s) % COLORS.length];
          const pts = s.points;
          return (
            <g key={s.id}>
              {pts.length > 1 && <polyline fill="none" stroke={c} strokeWidth="2" strokeDasharray={s.dashed ? "5 4" : undefined} points={pts.map((p) => `${X(p.d)},${Y(p.v)}`).join(" ")} />}
              {(pts.length <= 12 ? pts : [pts.at(-1)!]).map((p) => <circle key={p.d} cx={X(p.d)} cy={Y(p.v)} r="3.5" fill={c}><title>{`${s.label}: Rp${p.v.toLocaleString("id-ID")}/kg, ${p.d}`}</title></circle>)}
            </g>
          );
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {series.map((s, i) => (
          <li key={s.id}>
            <button type="button" onClick={() => setHide((h) => { const n = new Set(h); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} className={`inline-flex items-center gap-1.5 ${hide.has(s.id) || !s.points.length ? "opacity-40" : ""}`} aria-pressed={!hide.has(s.id)}>
              <span className="inline-block h-0.5 w-5" style={{ background: COLORS[i % COLORS.length] }} />{s.label}{!s.points.length ? " (belum ada data)" : ""}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
