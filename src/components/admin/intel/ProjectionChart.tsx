// A small chart for one projection: recent values, then the projected value with the range where 8 in 10 past
// outcomes fell. Drawn on the server; no script.
import type { Projection } from "@/lib/intel/forecast";

const W = 320, H = 96, PAD = { l: 6, r: 44, t: 8, b: 8 };
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}rb` : String(Math.round(n)));

export function ProjectionChart({ points, p }: { points: Array<{ d: string; v: number }>; p: Projection }) {
  const hist = points.slice(-40);
  const lo = Math.min(...hist.map((x) => x.v), p.low), hi = Math.max(...hist.map((x) => x.v), p.high);
  const span = hi - lo || hi || 1;
  // the projection sits five slots to the right of the last value
  const slots = hist.length - 1 + 5;
  const x = (i: number) => PAD.l + (i / slots) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / span) * (H - PAD.t - PAD.b);
  const xl = x(hist.length - 1), xt = x(slots), yl = y(p.last.v);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Riwayat harga dan proyeksi ${p.horizonDays} hari: sekitar ${p.value}, rentang ${p.low} sampai ${p.high}`}>
      <polygon points={`${xl},${yl} ${xt},${y(p.high)} ${xt},${y(p.low)}`} fill="#0b4f6c" opacity="0.14" />
      <polyline points={hist.map((o, i) => `${x(i)},${y(o.v)}`).join(" ")} fill="none" stroke="#0b4f6c" strokeWidth="1.6" strokeLinejoin="round" />
      <line x1={xl} y1={yl} x2={xt} y2={y(p.value)} stroke="#0b4f6c" strokeWidth="1.4" strokeDasharray="4 3" />
      <circle cx={xl} cy={yl} r="2.6" fill="#0b4f6c" />
      <circle cx={xt} cy={y(p.value)} r="2.6" fill="#fff" stroke="#0b4f6c" strokeWidth="1.4" />
      <text x={xt + 5} y={y(p.high) + 3} fontSize="9" fill="#555">{short(p.high)}</text>
      <text x={xt + 5} y={y(p.low) + 3} fontSize="9" fill="#555">{short(p.low)}</text>
    </svg>
  );
}
