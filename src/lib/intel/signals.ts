// Turns collected prices and Dipasaria's own records into signals. Pure functions: same input, same signals.
// Every signal lists the values behind it (each with source, date and kind), says why it fired, and how much to trust
// it. Stale values (older than twice their rhythm) are never used. Thresholds are deliberately plain and listed here.
import type { IntelDataClass, IntelLink, IntelObservation, IntelReference, IntelSeries, Purchase } from "@/lib/types";
import type { DemandRow } from "@/lib/data/repo";
import { addDays } from "@/lib/format";
import { LEVEL_LABEL, sourceInfo, STALE_AFTER_DAYS } from "./sources";
import { project } from "./forecast";

export type Confidence = "high" | "medium" | "low";
export interface SignalValue { label: string; value: number | null; unit: string; source: string; url: string; as_of: string | null; data_class: IntelDataClass }
export interface Signal {
  id: string;
  kind: "price_move" | "own_cost" | "spread" | "demand" | "reference" | "projection";
  product_id: string | null;
  title: string;
  body: string;
  tone: "opportunity" | "warning" | "info";
  confidence: Confidence;
  values: SignalValue[];
}
export interface SignalInput {
  today: string;
  products: Array<{ id: string; name: string; category_id: string }>;
  links: Map<string, IntelLink[]>;
  series: IntelSeries[];
  obs: IntelObservation[];
  purchases: Purchase[];
  demand: DemandRow[];
  /** assumed cost of moving 1 kg from a nearby province to Jakarta (Rp), shown as an estimate */
  transportPerKg: number;
  /** prices set by regulation, compared with the national market price of their series */
  references?: IntelReference[];
}

/** A price move counts when it is at least this far from the 4-week median: landings swing more than shop prices. */
export const MOVE_THRESHOLD: Partial<Record<IntelSeries["level"], number>> = { landing: 0.1, producer: 0.05, wholesale: 0.05, retail_traditional: 0.05, retail_modern: 0.05, consumer: 0.05 };
export const MIN_BASELINE_POINTS = 8;
export const DEMAND_MIN_ORDERS = 5;
export const DEMAND_CHANGE = 0.25;
/** A market price this far past a reference price (below a floor, above a ceiling) makes a signal. */
export const REFERENCE_GAP = 0.03;
/** Provinces a truck reaches from Jakarta within a day, for the chicken and egg spread. */
/** A port in Java counts as within a day's drive of Jakarta; its monthly average must be this far below the Java median. */
export const PORT_DISCOUNT = 0.25;
const JAVA = /Jawa|Banten|DKI|Yogyakarta/;
export const NEAR_JAKARTA = ["Banten", "Jawa Barat", "Jawa Tengah", "DI Yogyakarta", "Jawa Timur", "Lampung"];

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function isStale(s: Pick<IntelSeries, "cadence">, asOf: string, today: string): boolean {
  return daysBetween(asOf, today) > STALE_AFTER_DAYS[s.cadence];
}

function value(s: IntelSeries, o: IntelObservation | null, label?: string): SignalValue {
  const src = sourceInfo(s.source_id);
  return { label: label ?? `${s.name}, ${LEVEL_LABEL[s.level].toLowerCase()}, ${s.region_name}`, value: o?.value ?? null, unit: s.unit, source: src ? `${src.name} (${src.publisher})` : s.source_id, url: s.source_url, as_of: o?.as_of ?? null, data_class: s.data_class };
}
const est = (label: string, v: number, unit: string, how: string): SignalValue => ({ label, value: Math.round(v), unit, source: how, url: "", as_of: null, data_class: "estimate" });
const internal = (label: string, v: number, unit: string, asOf: string): SignalValue => ({ label, value: Math.round(v), unit, source: "Dipasaria, Belanja subuh dan pesanan", url: "", as_of: asOf, data_class: "internal" });

export function computeSignals(inp: SignalInput): { signals: Signal[]; notes: string[] } {
  const signals: Signal[] = [];
  const notes: string[] = [];
  const points = new Map<string, IntelObservation[]>();
  for (const o of inp.obs) (points.get(o.series_id) ?? points.set(o.series_id, []).get(o.series_id)!).push(o);
  for (const xs of points.values()) xs.sort((a, b) => a.as_of.localeCompare(b.as_of));
  const latest = (s: IntelSeries) => { const xs = points.get(s.id); const o = xs?.at(-1) ?? null; return o && !isStale(s, o.as_of, inp.today) ? o : null; };
  const find = (p: Partial<IntelSeries>) => inp.series.filter((s) => Object.entries(p).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v));
  const productName = new Map(inp.products.map((p) => [p.id, p.name]));

  // 1. Price against its own 4-week median (national series linked to a product)
  let waiting = 0;
  const seenMove = new Set<string>();
  for (const [pid, links] of inp.links) {
    for (const l of links) {
      const levels = l.source_id === "pihps" ? (["producer", "retail_traditional"] as const) : l.source_id === "pipp" ? (["landing"] as const) : (["consumer"] as const);
      for (const level of levels) {
        for (const s of find({ source_id: l.source_id, commodity_key: l.commodity_key, level, region_kind: "national", cadence: "daily" })) {
          if (seenMove.has(s.id)) continue;
          seenMove.add(s.id);
          const now = latest(s);
          if (!now) continue;
          const base = (points.get(s.id) ?? []).filter((o) => o.as_of < now.as_of && o.as_of >= addDays(now.as_of, -28)).map((o) => o.value);
          if (base.length < MIN_BASELINE_POINTS) { waiting++; continue; }
          const med = median(base);
          const change = now.value / med - 1;
          const th = MOVE_THRESHOLD[level] ?? 0.1;
          if (Math.abs(change) < th) continue;
          const down = change < 0;
          signals.push({
            id: `move:${s.id}`, kind: "price_move", product_id: pid,
            title: `${s.name}: harga ${LEVEL_LABEL[level].toLowerCase()} ${down ? "turun" : "naik"} ${pct(Math.abs(change))} dari median 4 minggu`,
            body: down
              ? `Harga ${LEVEL_LABEL[level].toLowerCase()} nasional berada di bawah kisaran biasanya. Bila mutu dan ukuran sesuai, ini saat yang baik untuk membeli lebih banyak atau mengunci harga dengan pemasok.`
              : `Harga ${LEVEL_LABEL[level].toLowerCase()} nasional naik di atas kisaran biasanya. Periksa margin ${productName.get(pid) ?? "produk ini"} sebelum harga jual berikutnya ditetapkan.`,
            tone: down ? "opportunity" : "warning",
            confidence: base.length >= 15 ? "medium" : "low",
            values: [value(s, now, `${s.name}, ${LEVEL_LABEL[level].toLowerCase()}, terakhir`), est(`Median ${base.length} nilai sebelumnya (4 minggu)`, med, s.unit, `Dihitung dari ${sourceInfo(s.source_id)?.name ?? s.source_id}`)],
          });
        }
      }
    }
  }
  if (waiting) notes.push(`${waiting} deret harga harian belum punya ${MIN_BASELINE_POINTS} nilai dalam 4 minggu. Sinyal perubahan harganya muncul setelah data terkumpul.`);

  // 2. Dipasaria's own buying cost against the market
  const since = addDays(inp.today, -14);
  let costRules = 0;
  for (const [pid, links] of inp.links) {
    const buys = inp.purchases.filter((p) => p.product_id === pid && p.kind === "purchase" && p.unit === "kg" && p.qty > 0 && p.total_cost > 0 && p.delivery_date >= since);
    if (buys.length < 2) continue;
    const kg = buys.reduce((a, p) => a + p.qty, 0);
    const own = buys.reduce((a, p) => a + p.total_cost, 0) / kg;
    const lastBuy = buys.map((p) => p.delivery_date).sort().at(-1)!;
    for (const l of links) {
      const ref = l.source_id === "pipp"
        ? find({ source_id: "pipp", commodity_key: l.commodity_key, level: "landing", region_kind: "national", cadence: "monthly" })[0]
        : l.source_id === "pihps" ? find({ source_id: "pihps", commodity_key: l.commodity_key, level: "wholesale", region_kind: "province", region_code: "dki-jakarta" })[0] : undefined;
      const now = ref ? latest(ref) : null;
      if (!ref || !now) continue;
      costRules++;
      const ratio = own / now.value;
      const fish = l.source_id === "pipp";
      const high = fish ? 1.5 : 1.15, low = fish ? 0.9 : 0.95;
      if (ratio < high && ratio > low) continue;
      const above = ratio >= high;
      signals.push({
        id: `cost:${pid}:${ref.id}`, kind: "own_cost", product_id: pid,
        title: `${productName.get(pid) ?? pid}: biaya beli ${above ? "" : "−"}${pct(Math.abs(ratio - 1))} ${above ? "di atas" : "di bawah"} ${fish ? "harga pendaratan nasional bulan ini" : "harga pedagang besar Jakarta"}`,
        body: fish
          ? (above ? "Harga pendaratan adalah harga di tingkat nelayan; lelang, es, dan angkutan menambah biaya. Selisih sebesar ini tetap layak diperiksa: bandingkan pemasok dan ukuran yang dibeli." : "Biaya beli Anda di bawah rata-rata pendaratan nasional. Pastikan ukuran dan mutu sesuai standar, lalu pertahankan pemasok ini.")
          : (above ? "Anda membayar lebih mahal daripada pedagang besar di Jakarta. Minta penawaran dari pemasok lain atau langsung dari produsen." : "Biaya beli Anda di bawah harga pedagang besar Jakarta: pemasok yang layak dipertahankan."),
        tone: above ? "warning" : "opportunity",
        confidence: fish ? "low" : "medium",
        values: [internal(`Biaya beli rata-rata ${buys.length} pembelian, 14 hari`, own, "Rp/kg", lastBuy), value(ref, now)],
      });
    }
  }
  if (costRules === 0) notes.push("Perbandingan biaya beli menunggu catatan di Belanja subuh (paling sedikit 2 pembelian per kg dalam 14 hari untuk produk yang terhubung ke sumber).");

  // 3a. Chicken and eggs: cheapest producer province near Jakarta against Jakarta wholesale
  for (const key of ["com_7", "com_10"]) {
    const pid = [...inp.links].find(([, ls]) => ls.some((l) => l.source_id === "pihps" && l.commodity_key === key))?.[0] ?? null;
    if (!pid) continue;
    const dki = find({ source_id: "pihps", commodity_key: key, level: "wholesale", region_code: "dki-jakarta" })[0];
    const dkiNow = dki ? latest(dki) : null;
    const producers = find({ source_id: "pihps", commodity_key: key, level: "producer", region_kind: "province" }).filter((s) => NEAR_JAKARTA.includes(s.region_name)).map((s) => ({ s, o: latest(s) })).filter((x): x is { s: IntelSeries; o: IntelObservation } => Boolean(x.o));
    if (!dki || !dkiNow || producers.length === 0) continue;
    const cheapest = producers.sort((a, b) => a.o.value - b.o.value)[0];
    const gap = dkiNow.value - cheapest.o.value - inp.transportPerKg;
    if (gap < 3000) continue;
    signals.push({
      id: `spread:${key}`, kind: "spread", product_id: pid,
      title: `${dki.name}: selisih ${rp(gap)}/kg antara produsen ${cheapest.s.region_name} dan pedagang besar Jakarta, setelah ongkos angkut`,
      body: `Harga di tingkat produsen ${cheapest.s.region_name} jauh di bawah harga pedagang besar Jakarta. Membeli langsung dari produsen atau pemasok di provinsi itu bisa menurunkan biaya. Ongkos angkut di sini perkiraan; periksa dengan penawaran nyata, termasuk rantai dingin dan dokumen halal.`,
      tone: "opportunity", confidence: "low",
      values: [value(cheapest.s, cheapest.o), value(dki, dkiNow), est("Ongkos angkut ke Jakarta (asumsi)", inp.transportPerKg, "Rp/kg", "Asumsi di Pengaturan intelijen"), est("Selisih setelah ongkos angkut", gap, "Rp/kg", "Dihitung")],
    });
  }

  // 3b. Fish: a port in Java (a day's drive from Jakarta) landing a linked species well below the other Java ports.
  // Java ports are compared with each other: the national average is pulled up by distant, dearer ports.
  const seenSpecies = new Set<string>(), seenNames = new Set<string>();
  const portSignals: Signal[] = [];
  for (const [pid, links] of inp.links) {
    for (const l of links.filter((x) => x.source_id === "pipp")) {
      if (seenSpecies.has(l.commodity_key)) continue;
      seenSpecies.add(l.commodity_key);
      const nat = find({ source_id: "pipp", commodity_key: l.commodity_key, level: "landing", region_kind: "national", cadence: "monthly" })[0];
      const natNow = nat ? latest(nat) : null;
      const ports = find({ source_id: "pipp", commodity_key: l.commodity_key, region_kind: "port", cadence: "monthly" }).map((s) => ({ s, o: latest(s) })).filter((x): x is { s: IntelSeries; o: IntelObservation } => Boolean(x.o));
      if (!nat || !natNow || ports.length < 3) continue;
      // a port average more than 3x away from the middle port is more likely a data slip than a price
      const mid = median(ports.map((x) => x.o.value));
      const java = ports.filter((x) => x.o.value >= mid / 3 && x.o.value <= mid * 3 && JAVA.test(x.s.region_name)).sort((a, b) => a.o.value - b.o.value);
      if (java.length < 3 || seenNames.has(nat.name.toLowerCase())) continue;
      const best = java[0];
      const javaMid = median(java.map((x) => x.o.value));
      const off = 1 - best.o.value / javaMid;
      if (off < PORT_DISCOUNT) continue;
      seenNames.add(nat.name.toLowerCase());
      portSignals.push({
        id: `ports:${l.commodity_key}`, kind: "spread", product_id: pid,
        title: `${best.s.name}: ${best.s.region_name} ${rp(best.o.value)}/kg bulan ini, ${pct(off)} di bawah pelabuhan lain di Jawa`,
        body: `Dari ${java.length} pelabuhan di Jawa yang melaporkan jenis ini bulan ini, ${best.s.region_name} termurah. Layak ditanyakan ke pemasok atau pengepul di sana. Rata-rata pelabuhan mencampur ukuran dan mutu, jadi pastikan ukuran sebelum membeli.`,
        tone: "opportunity", confidence: "low",
        values: [value(best.s, best.o), est(`Median ${java.length} pelabuhan di Jawa bulan ini`, javaMid, "Rp/kg", "Dihitung dari PIPP"), value(nat, natNow, `${nat.name}, rata-rata pendaratan nasional bulan ini`)],
      });
    }
  }
  // the deepest discounts first, at most five, so the page stays readable
  signals.push(...portSignals.sort((a, b) => (a.values[0].value ?? 0) / (a.values[1].value ?? 1) - (b.values[0].value ?? 0) / (b.values[1].value ?? 1)).slice(0, 3));

  // 3c. Market price against a reference price set by regulation
  for (const ref of inp.references ?? []) {
    const s = find({ source_id: ref.source_id, commodity_key: ref.commodity_key, level: ref.level, region_kind: "national", cadence: "daily" })[0];
    const now = s ? latest(s) : null;
    if (!s || !now) continue;
    const gap = now.value / ref.value - 1;
    const below = ref.kind === "floor" && gap <= -REFERENCE_GAP, above = ref.kind === "ceiling" && gap >= REFERENCE_GAP;
    if (!below && !above) continue;
    const pid = [...inp.links].find(([, ls]) => ls.some((l) => l.source_id === ref.source_id && l.commodity_key === ref.commodity_key))?.[0] ?? null;
    signals.push({
      id: `ref:${ref.id}`, kind: "reference", product_id: pid,
      title: `${s.name}: harga ${LEVEL_LABEL[s.level].toLowerCase()} ${rp(now.value)}/kg, ${pct(Math.abs(gap))} ${below ? "di bawah" : "di atas"} harga acuan ${rp(ref.value)}`,
      body: below
        ? `Harga di tingkat produsen di bawah harga acuan pemerintah biasanya menandakan pasokan longgar. Saat yang baik untuk menegosiasikan harga beli atau kontrak pasokan; harga bisa naik lagi bila pemerintah menyerap pasokan.${ref.note ? ` ${ref.note}` : ""}`
        : `Harga konsumen di atas harga acuan pemerintah menandakan pasokan ketat. Periksa harga jual dan margin Anda, dan amankan pasokan lebih awal.${ref.note ? ` ${ref.note}` : ""}`,
      tone: below ? "opportunity" : "warning", confidence: "medium",
      values: [value(s, now), { label: ref.name, value: ref.value, unit: ref.unit, source: ref.regulation || "Harga acuan", url: ref.source_url, as_of: ref.valid_from, data_class: "official" }],
    });
  }

  // 3d. A 7-day projection that calls a direction. Rare by design: the whole projected range must lie on one side of
  // today's price, and the method's past calls must have been right at least 6 times in 10 (see forecast.ts).
  for (const sid of seenMove) {
    const s = inp.series.find((x) => x.id === sid);
    const r = s ? project(s, points.get(sid) ?? [], inp.today) : null;
    if (!s || !r?.ok || r.p.direction === "flat") continue;
    const p = r.p, up = p.direction === "up";
    const pid = [...inp.links].find(([, ls]) => ls.some((l) => l.source_id === s.source_id && l.commodity_key === s.commodity_key))?.[0] ?? null;
    signals.push({
      id: `proj:${s.id}`, kind: "projection", product_id: pid,
      title: `${s.name}: proyeksi harga ${LEVEL_LABEL[s.level].toLowerCase()} ${up ? "naik" : "turun"} ke sekitar ${rp(p.value)} dalam 7 hari (${rp(p.low)} sampai ${rp(p.high)})`,
      body: `${up ? "Bila stok dan mutu memungkinkan, pertimbangkan membeli atau mengunci harga lebih awal." : "Bila stok cukup, pembelian besar bisa ditunda beberapa hari."} Ini proyeksi, bukan kepastian: metode "${p.methodLabel}" diuji pada ${p.tests} hari yang tidak dipakai untuk memilihnya, galat rata-rata ${(p.error * 100).toFixed(1)}%, dan arah yang disebutnya benar ${p.directionHits} dari ${p.directionCalls} kali.`,
      tone: up ? "warning" : "opportunity", confidence: "low",
      values: [value(s, { series_id: s.id, as_of: p.last.d, value: p.last.v, fetched_at: "" }), { label: `Proyeksi ${p.horizonDays} hari`, value: p.value, unit: s.unit, source: "Dipasaria, dihitung dari riwayat harga di atas", url: "", as_of: p.target, data_class: "projection" }],
    });
  }

  // 4. Own demand: last 4 weeks against the 4 weeks before
  const cut = addDays(inp.today, -28), prevCut = addDays(inp.today, -56);
  let demandRules = 0;
  for (const p of inp.products) {
    const rows = inp.demand.filter((d) => d.product_id === p.id);
    const recent = rows.filter((d) => d.date > cut && d.date <= inp.today), before = rows.filter((d) => d.date > prevCut && d.date <= cut);
    const orders = recent.reduce((a, d) => a + d.orders, 0);
    if (orders < DEMAND_MIN_ORDERS) continue;
    demandRules++;
    const qNow = recent.reduce((a, d) => a + d.qty, 0), qBefore = before.reduce((a, d) => a + d.qty, 0);
    const unit = recent[0]?.unit ?? "";
    if (qBefore === 0) {
      signals.push({ id: `demand:${p.id}`, kind: "demand", product_id: p.id, title: `${p.name}: ${orders} pesanan dalam 4 minggu, tanpa pesanan 4 minggu sebelumnya`, body: "Permintaan baru. Pastikan pasokan dan stok cukup bila tren berlanjut.", tone: "opportunity", confidence: "high", values: [internal("Jumlah dipesan, 4 minggu terakhir", qNow, unit, inp.today)] });
      continue;
    }
    const change = qNow / qBefore - 1;
    if (Math.abs(change) < DEMAND_CHANGE) continue;
    signals.push({
      id: `demand:${p.id}`, kind: "demand", product_id: p.id,
      title: `${p.name}: permintaan ${change > 0 ? "naik" : "turun"} ${pct(Math.abs(change))} dibanding 4 minggu sebelumnya`,
      body: change > 0 ? "Tambah jumlah beli di lelang dan pastikan pemasok cadangan. Bila pasokan ketat, pertimbangkan harga." : "Kurangi jumlah beli agar tidak tersisa, atau dorong produk ini lewat promo bila pasokan sedang murah.",
      tone: change > 0 ? "opportunity" : "warning", confidence: "high",
      values: [internal("Jumlah dipesan, 4 minggu terakhir", qNow, unit, inp.today), internal("Jumlah dipesan, 4 minggu sebelumnya", qBefore, unit, cut)],
    });
  }
  if (demandRules === 0) notes.push(`Tren permintaan muncul untuk produk dengan paling sedikit ${DEMAND_MIN_ORDERS} pesanan dalam 4 minggu.`);

  const rank = { warning: 0, opportunity: 1, info: 2 }, conf = { high: 0, medium: 1, low: 2 };
  signals.sort((a, b) => rank[a.tone] - rank[b.tone] || conf[a.confidence] - conf[b.confidence]);
  return { signals, notes };
}
