"use client";
// Fishing ports on an OpenStreetMap base (free, no key), coloured by this month's landing price of the chosen species:
// green cheapest third, amber middle, red dearest third, grey no price reported. A table below lists the same.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

export interface MapPoint { id: string; name: string; lat: number; lng: number; province: string; port_class: string | null; price: number | null; as_of: string | null }

const COLOR = { low: "#15803d", mid: "#d97706", high: "#be123c", none: "#9ca3af" };

export function PortMap({ points, label }: { points: MapPoint[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !box.current) return;
      map = L.map(box.current, { scrollWheelZoom: false }).setView([-2.5, 118], 5);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 12, attribution: "© OpenStreetMap" }).addTo(map);
      const priced = points.filter((p) => p.price !== null).map((p) => p.price!).sort((a, b) => a - b);
      const q1 = priced.at(Math.floor(priced.length / 3)) ?? 0, q2 = priced.at(Math.floor((2 * priced.length) / 3)) ?? 0;
      for (const p of points) {
        const c = p.price === null ? COLOR.none : p.price <= q1 ? COLOR.low : p.price <= q2 ? COLOR.mid : COLOR.high;
        const m = L.circleMarker([p.lat, p.lng], { radius: p.price === null ? 4 : 7, color: c, fillColor: c, fillOpacity: 0.8, weight: 1 }).addTo(map);
        const tip = document.createElement("div");
        const title = document.createElement("strong"); title.textContent = p.name; tip.append(title);
        tip.append(document.createElement("br"), `${p.port_class ?? "Pelabuhan"} · ${p.province}`);
        tip.append(document.createElement("br"), p.price === null ? `${label}: belum ada laporan bulan ini` : `${label}: Rp${p.price.toLocaleString("id-ID")}/kg${p.as_of ? ` (bulan ${p.as_of.slice(0, 7)})` : ""}`);
        m.bindTooltip(tip);
      }
    })();
    return () => { cancelled = true; map?.remove(); };
  }, [points, label]);
  return <div ref={box} className="h-[420px] w-full rounded-lg border border-line" role="region" aria-label={`Peta pelabuhan perikanan, harga ${label}`} />;
}
