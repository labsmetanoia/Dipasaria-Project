import { getRepo } from "@/lib/data";
import { latestOf, loadIntel } from "@/lib/intel/view";
import { regionSlug } from "@/lib/intel/sources";
import Link from "@/components/Link";
import { PortMap, type MapPoint, type MapSupplier } from "@/components/admin/intel/PortMap";
import { SST_CELL_DEG } from "@/lib/intel/oisst";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/intel/suppliers";
import type { IntelLayer, SstPoint } from "@/lib/types";
import { formatValue } from "@/components/admin/intel/Labels";
import { formatDate } from "@/lib/format";
import { NEAR_JAKARTA } from "@/lib/intel/signals";
import { pihpsEnabled } from "@/lib/intel/pihps";

export const dynamic = "force-dynamic";

export default async function IntelMapPage({ searchParams }: { searchParams: Promise<{ jenis?: string }> }) {
  const repo = await getRepo();
  const d = await loadIntel(repo);
  const { jenis } = await searchParams;
  // phase 2 layers: absent (not an error) until the database upgrade has run and the first collection is in
  const sst = (await repo.getIntelLayer("sst").catch(() => null)) as IntelLayer<{ points: SstPoint[] }> | null;
  const directory = (await repo.listIntelSuppliers().catch(() => null)) ?? [];
  const suppliers: MapSupplier[] = directory.filter((s) => s.lat !== null && s.lng !== null && s.status !== "dropped").map((s) => ({ id: s.id, name: s.name, lat: s.lat!, lng: s.lng!, kind: KIND_LABEL[s.kind], status: STATUS_LABEL[s.status], products: s.products }));
  const inDirectory = new Set(directory.map((s) => s.name.trim().toLowerCase()));
  const prospectHref = (p: { name: string; province: string; lat?: number; lng?: number }) => `/admin/intel/pemasok?${new URLSearchParams({ nama: p.name, jenis: "pelabuhan", provinsi: p.province, ...(p.lat !== undefined && p.lng !== undefined ? { lat: String(p.lat), lng: String(p.lng) } : {}), asal: "pipp" })}`;
  const prospect = (name: string, province: string, lat?: number, lng?: number) => (inDirectory.has(name.trim().toLowerCase()) ? <span className="text-xs text-success-600">di direktori</span> : <Link href={prospectHref({ name, province, lat, lng })} className="text-xs font-semibold text-ocean-900 underline">Jadikan prospek</Link>);
  // species a product is linked to, with port prices collected
  const linkedKeys = new Set([...d.links.values()].flatMap((x) => x.links).filter((l) => l.source_id === "pipp").map((l) => l.commodity_key));
  const options = d.species.filter((s) => linkedKeys.has(s.key));
  const pick = options.find((o) => o.key === jenis) ?? options[0];
  const portSeries = pick ? d.series.filter((s) => s.source_id === "pipp" && s.commodity_key === pick.key && s.region_kind === "port" && s.cadence === "monthly") : [];
  const priceAt = new Map(portSeries.map((s) => { const l = latestOf(s, d.obs, d.today); return [s.region_code, l.o && !l.stale ? l.o : null] as const; }));
  const points: MapPoint[] = d.places.filter((p) => p.kind === "port").map((p) => { const o = priceAt.get(regionSlug(p.name)) ?? null; return { id: p.id, name: p.name, lat: p.lat, lng: p.lng, province: p.province, port_class: p.port_class, price: o?.value ?? null, as_of: o?.as_of ?? null }; });
  const withPrice = points.filter((p) => p.price !== null).sort((a, b) => a.price! - b.price!);
  const unplaced = portSeries.filter((s) => !d.places.some((p) => regionSlug(p.name) === s.region_code)).map((s) => ({ s, o: priceAt.get(s.region_code) })).filter((x) => x.o);
  // chicken and eggs: producer price by province, cheapest first, with the provinces near Jakarta marked
  const provinces = (key: string) => d.series.filter((s) => s.source_id === "pihps" && s.commodity_key === key && s.level === "producer" && s.region_kind === "province").map((s) => ({ s, ...latestOf(s, d.obs, d.today) })).filter((x) => x.o && !x.stale).sort((a, b) => a.o!.value - b.o!.value);

  return (
    <div className="space-y-5">
      <section className="card p-4">
        <form className="flex flex-wrap items-end gap-2" action="/admin/intel/peta">
          <label className="text-sm"><span className="label">Jenis ikan</span>
            <select name="jenis" defaultValue={pick?.key} className="input py-1.5">{options.map((o) => <option key={o.key} value={o.key}>{o.name}{o.latin ? ` (${o.latin})` : ""}</option>)}</select>
          </label>
          <button className="btn-secondary py-2">Tampilkan</button>
        </form>
        {d.places.length === 0 ? <p className="mt-3 text-sm text-mute">Lokasi pelabuhan belum diambil. Buka Sumber data lalu tekan &quot;Ambil data sekarang&quot;.</p> : (
          <div className="mt-3 space-y-2">
            <PortMap points={points} label={pick?.name ?? "harga"} sst={sst?.data.points} sstDate={sst?.as_of} cell={SST_CELL_DEG} suppliers={suppliers} />
            <p className="text-xs text-mute"><span className="font-semibold text-success-600">Hijau</span> sepertiga termurah, <span className="font-semibold text-warn-600">jingga</span> tengah, <span className="font-semibold text-gold-ink">merah</span> sepertiga termahal, abu-abu belum ada laporan bulan ini. Harga: rata-rata pendaratan bulan berjalan menurut PIPP (KKP). {d.places.length} pelabuhan yang pernah melapor pendaratan.{suppliers.length > 0 ? " Titik biru: pemasok di direktori Anda." : ""}</p>
            <p className="text-xs text-mute">Suhu permukaan laut: NOAA OISST, petak 2°, statistik resmi, terlambat 1–2 hari. Suhu dan selisihnya dari rata-rata hanya petunjuk kondisi laut, bukan perkiraan tangkapan. Prakiraan gelombang belum tersedia sebagai data terbuka: lihat <a href="https://maritim.bmkg.go.id/cuaca/maritim" target="_blank" rel="noreferrer" className="underline">prakiraan maritim BMKG</a>.</p>
          </div>
        )}
      </section>

      {pick && (
        <section className="card p-4">
          <h2 className="text-ocean-900">{pick.name}: harga pendaratan per pelabuhan bulan ini</h2>
          {withPrice.length + unplaced.length === 0 ? <p className="mt-1 text-sm text-mute">Belum ada laporan pelabuhan untuk jenis ini bulan ini.</p> : (
            <ul className="mt-2 divide-y divide-line text-sm" data-port-prices>
              {withPrice.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1"><span>{p.name}, {p.province} {prospect(p.name, p.province, p.lat, p.lng)}</span><span className="font-semibold">{formatValue(p.price, "Rp/kg")}</span></li>)}
              {unplaced.map(({ s, o }) => <li key={s.id} className="flex justify-between gap-2 py-1"><span>{s.region_name} <span className="text-xs text-mute">(lokasi belum ada di peta)</span> {prospect(s.region_name.split(",")[0], s.region_name.split(",").slice(1).join(",").trim())}</span><span className="font-semibold">{formatValue(o!.value, "Rp/kg")}</span></li>)}
            </ul>
          )}
        </section>
      )}

      {pihpsEnabled() && <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[{ key: "com_7", title: "Daging ayam ras: harga produsen per provinsi" }, { key: "com_10", title: "Telur ayam ras: harga produsen per provinsi" }].map(({ key, title }) => {
          const rows = provinces(key);
          return (
            <div key={key} className="card min-w-0 p-4">
              <h2 className="text-ocean-900">{title}</h2>
              {rows.length === 0 ? <p className="mt-1 text-sm text-mute">Belum ada data.</p> : (
                <>
                  <ul className="mt-2 divide-y divide-line text-sm">{rows.map(({ s, o }) => <li key={s.id} className="flex justify-between gap-2 py-1"><span>{s.region_name}{NEAR_JAKARTA.includes(s.region_name) ? <span className="ml-1 text-xs text-success-600">dekat Jakarta</span> : null}</span><span className="font-semibold">{formatValue(o!.value, s.unit)}</span></li>)}</ul>
                  <p className="mt-1 text-xs text-mute">PIHPS (Bank Indonesia), {formatDate(rows[0].o!.as_of, "short")}. Statistik resmi.</p>
                </>
              )}
            </div>
          );
        })}
      </section>}
    </div>
  );
}
