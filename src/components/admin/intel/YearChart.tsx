// One measure by calendar month, one line per year, so the season shows. Plain SVG, drawn on the server.
import type { YearTable } from "@/lib/intel/season";

const COLORS = ["#9ca3af", "#0b4f6c", "#c2410c", "#15803d"];
const W = 520, H = 220, L = 58, R = 12, T = 12, B = 28;
const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function ticks(lo: number, hi: number): number[] {
  const span = hi - lo || hi || 1, step0 = span / 4, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  // the last tick is the first one at or above the highest value, so no point is drawn outside the frame
  for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(v); if (v >= hi || out.length > 12) break; }
  return out;
}

export function YearChart({ table, format, running, label }: { table: YearTable; format: (v: number) => string; running?: { year: number; month: number }; label: string }) {
  const years = Object.keys(table).map(Number).sort();
  const vals = years.flatMap((y) => table[y].filter((v): v is number => v !== null));
  if (vals.length === 0) return <p className="text-sm text-mute">Belum ada data.</p>;
  const tk = ticks(Math.min(...vals) * 0.97, Math.max(...vals) * 1.03);
  const y0 = tk[0], y1 = tk[tk.length - 1];
  const X = (m: number) => L + (m / 11) * (W - L - R), Y = (v: number) => T + (1 - (v - y0) / Math.max(y1 - y0, 1e-9)) * (H - T - B);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        {tk.map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#e5e7eb" /><text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize="10.5" fill="#6b7280">{format(v)}</text></g>)}
        {MON.map((m, i) => <text key={m} x={X(i)} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#6b7280">{m}</text>)}
        {years.map((y, yi) => {
          const c = COLORS[(COLORS.length - years.length + yi + COLORS.length) % COLORS.length];
          const pts = table[y].map((v, m) => ({ v, m })).filter((p): p is { v: number; m: number } => p.v !== null);
          // the running month is incomplete: it is drawn as a hollow dot and left out of the line
          const solid = pts.filter((p) => !(running && running.year === y && running.month === p.m));
          return (
            <g key={y}>
              {solid.length > 1 && <polyline fill="none" stroke={c} strokeWidth={yi === years.length - 1 ? 2.5 : 1.75} points={solid.map((p) => `${X(p.m)},${Y(p.v)}`).join(" ")} />}
              {pts.map((p) => { const run = running && running.year === y && running.month === p.m; return <circle key={p.m} cx={X(p.m)} cy={Y(p.v)} r={run ? 4 : 2.5} fill={run ? "#fff" : c} stroke={c} strokeWidth="1.5"><title>{`${MON[p.m]} ${y}: ${format(p.v)}${run ? " (bulan berjalan, belum lengkap)" : ""}`}</title></circle>; })}
            </g>
          );
        })}
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {years.map((y, yi) => <li key={y} className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-5" style={{ background: COLORS[(COLORS.length - years.length + yi + COLORS.length) % COLORS.length] }} />{y}</li>)}
        {running && <li className="inline-flex items-center gap-1.5 text-mute"><span className="inline-block h-2 w-2 rounded-full border border-ink/60" />bulan berjalan, belum lengkap</li>}
      </ul>
    </div>
  );
}
