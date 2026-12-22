"use client";
// Fishing ports on an OpenStreetMap base (free, no key), coloured by this month's landing price of the chosen species:
// green cheapest third, amber middle, red dearest third, grey no price reported. Optional layers: sea-surface
// temperature (NOAA OISST, 2° cells) and the suppliers in the directory that have coordinates.
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { SstPoint } from "@/lib/types";

export interface MapPoint { id: string; name: string; lat: number; lng: number; province: string; port_class: string | null; price: number | null; as_of: string | null }
export interface MapSupplier { id: string; name: string; lat: number; lng: number; kind: string; status: string; products: string }

const COLOR = { low: "#15803d", mid: "#d97706", high: "#be123c", none: "#9ca3af", supplier: "#0b4f6c" };
export const SST_MIN = 26, SST_MAX = 32;
/** 26 °C blue to 32 °C red. */
export const sstColor = (t: number) => `hsl(${Math.round(220 - 220 * Math.min(1, Math.max(0, (t - SST_MIN) / (SST_MAX - SST_MIN))))} 80% 50%)`;

const NONE: MapSupplier[] = [];

export function PortMap({ points, label, sst, sstDate, cell = 2, suppliers = NONE }: { points: MapPoint[]; label: string; sst?: SstPoint[]; sstDate?: string; cell?: number; suppliers?: MapSupplier[] }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const sstRef = useRef<import("leaflet").LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [showSst, setShowSst] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !box.current) return;
      const map = L.map(box.current, { scrollWheelZoom: false }).setView([-2.5, 118], 5);
      mapRef.current = map;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 12, attribution: "© OpenStreetMap" }).addTo(map);
      const tip = (lines: string[]) => { const d = document.createElement("div"); lines.forEach((t, i) => { if (i === 0) { const b = document.createElement("strong"); b.textContent = t; d.append(b); } else d.append(document.createElement("br"), t); }); return d; };
      if (sst?.length) {
        // its own pane under the markers, so ports stay on top and keep their tooltips
        map.createPane("sst").style.zIndex = "350";
        const g = L.layerGroup();
        for (const p of sst) {
          L.rectangle([[p.lat - cell / 2, p.lng - cell / 2], [p.lat + cell / 2, p.lng + cell / 2]], { pane: "sst", stroke: false, fillColor: sstColor(p.sst), fillOpacity: 0.45, interactive: true })
            .bindTooltip(tip([`${p.sst.toLocaleString("id-ID", { maximumFractionDigits: 1 })} °C`, p.anom === null ? "" : `${p.anom > 0 ? "+" : ""}${p.anom.toLocaleString("id-ID", { maximumFractionDigits: 1 })} °C dari rata-rata`, sstDate ? `NOAA OISST, ${sstDate}` : "NOAA OISST"].filter(Boolean)))
            .addTo(g);
        }
        sstRef.current = g;
      }
      const priced = points.filter((p) => p.price !== null).map((p) => p.price!).sort((a, b) => a - b);
      const q1 = priced.at(Math.floor(priced.length / 3)) ?? 0, q2 = priced.at(Math.floor((2 * priced.length) / 3)) ?? 0;
      for (const p of points) {
        const c = p.price === null ? COLOR.none : p.price <= q1 ? COLOR.low : p.price <= q2 ? COLOR.mid : COLOR.high;
        L.circleMarker([p.lat, p.lng], { radius: p.price === null ? 4 : 7, color: c, fillColor: c, fillOpacity: 0.8, weight: 1 })
          .bindTooltip(tip([p.name, `${p.port_class ?? "Pelabuhan"} · ${p.province}`, p.price === null ? `${label}: belum ada laporan bulan ini` : `${label}: Rp${p.price.toLocaleString("id-ID")}/kg${p.as_of ? ` (bulan ${p.as_of.slice(0, 7)})` : ""}`]))
          .addTo(map);
      }
      for (const s of suppliers) {
        L.circleMarker([s.lat, s.lng], { radius: 8, color: "#ffffff", fillColor: COLOR.supplier, fillOpacity: 1, weight: 2 })
          .bindTooltip(tip([s.name, `${s.kind} · ${s.status}`, s.products].filter(Boolean)))
          .addTo(map);
      }
      setReady(true);
    })();
    return () => { cancelled = true; mapRef.current?.remove(); mapRef.current = null; sstRef.current = null; setReady(false); };
  }, [points, label, sst, sstDate, cell, suppliers]);

  useEffect(() => {
    const map = mapRef.current, g = sstRef.current;
    if (!ready || !map || !g) return;
    if (showSst) g.addTo(map); else g.remove();
  }, [showSst, ready]);

  return (
    <div className="space-y-2">
      {sst && sst.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <input type="checkbox" checked={showSst} onChange={(e) => setShowSst(e.target.checked)} />
          Tampilkan suhu permukaan laut{sstDate ? ` (${sstDate})` : ""}
          {showSst && <span className="inline-flex items-center gap-1 text-xs text-mute">{SST_MIN} °C<span className="inline-block h-2 w-24 rounded" style={{ background: `linear-gradient(to right, ${sstColor(SST_MIN)}, ${sstColor((SST_MIN + SST_MAX) / 2)}, ${sstColor(SST_MAX)})` }} />{SST_MAX} °C</span>}
        </label>
      )}
      <div ref={box} className="h-[420px] w-full rounded-lg border border-line" role="region" aria-label={`Peta pelabuhan perikanan, harga ${label}`} />
    </div>
  );
}
