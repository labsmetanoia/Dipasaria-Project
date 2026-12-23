// CSV downloads of the market-intelligence data (owner only): the values of one commodity at one source, the supplier
// directory, or the trade table. Text cells are made safe for spreadsheets (no formulas).
import { getPrincipal } from "@/lib/auth";
import { can } from "@/lib/roles";
import { getRepo } from "@/lib/data";
import { addDays, nowJakarta } from "@/lib/format";
import { csv } from "@/lib/intel/economy";
import { CLASS_LABEL, LEVEL_LABEL, sourceInfo } from "@/lib/intel/sources";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/intel/suppliers";
import { HS_CODES } from "@/lib/intel/comtrade";

export const dynamic = "force-dynamic";

const file = (name: string, body: string) => new Response("\uFEFF" + body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const me = await getPrincipal();
  if (!me || !can(me.role, null)) return new Response("Unauthorized", { status: 401 });
  const q = new URL(req.url).searchParams;
  const repo = await getRepo();
  const today = nowJakarta().date;
  const kind = q.get("jenis") ?? "harga";
  if (kind === "pemasok") {
    const rows = await repo.listIntelSuppliers();
    return file(`dipasaria-pemasok-${today}.csv`, csv(["nama", "jenis", "status", "produk", "provinsi", "kabupaten_kota", "alamat", "lintang", "bujur", "kontak", "telepon", "situs", "kapasitas", "sertifikat", "catatan", "asal", "diperbarui"],
      rows.map((s) => [s.name, KIND_LABEL[s.kind], STATUS_LABEL[s.status], s.products, s.province, s.regency, s.address, s.lat, s.lng, s.contact_name, s.phone, s.website, s.capacity, s.certifications, s.notes, s.origin, s.updated_at.slice(0, 10)])));
  }
  if (kind === "perdagangan") {
    const rows = await repo.listIntelTrade();
    const label = new Map(HS_CODES.map((c) => [c.hs, c.label]));
    return file(`dipasaria-perdagangan-${today}.csv`, csv(["tahun", "arus", "hs", "kelompok", "mitra", "nilai_usd", "berat_kg", "usd_per_kg", "sumber", "diambil"],
      rows.map((r) => [r.period, r.flow === "X" ? "ekspor" : "impor", r.hs, label.get(r.hs) ?? "", r.partner, r.value_usd, r.net_kg, r.net_kg ? Math.round((r.value_usd / r.net_kg) * 100) / 100 : null, "UN Comtrade", r.fetched_at.slice(0, 10)])));
  }
  const source = q.get("sumber") ?? "";
  const key = q.get("komoditas") ?? "";
  const days = Math.min(1100, Math.max(7, Number(q.get("hari")) || 120));
  if (!/^[a-z0-9]{2,12}$/.test(source) || !/^[A-Za-z0-9_]{1,40}$/.test(key)) return new Response("Bad request", { status: 400 });
  const series = await repo.listIntelSeries({ source_id: source, commodity_keys: [key] });
  const obs = await repo.listIntelObservations(series.map((s) => s.id), addDays(today, -days));
  const byId = new Map(series.map((s) => [s.id, s]));
  const src = sourceInfo(source);
  return file(`dipasaria-${source}-${key}-${today}.csv`, csv(["tanggal", "nilai", "satuan", "komoditas", "nama_latin", "tingkat", "wilayah", "irama", "jenis_data", "sumber", "tautan_sumber", "diambil"],
    obs.map((o) => { const s = byId.get(o.series_id)!; return [o.as_of, o.value, s.unit, s.name, s.latin_name, LEVEL_LABEL[s.level], s.region_name, s.cadence, CLASS_LABEL[s.data_class], src ? `${src.name} (${src.publisher})` : source, s.source_url, o.fetched_at.slice(0, 10)]; })));
}
