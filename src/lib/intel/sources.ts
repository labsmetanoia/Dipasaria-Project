// The outside sources the market-intelligence desk collects from. Each was called directly and returned current data
// on 22 December 2026 (see docs/market-intelligence.md). None publishes API terms: values are always shown with the
// source's name and a link, and nothing is republished outside the back-office.
import type { IntelCadence, IntelDataClass, IntelLevel } from "@/lib/types";

export interface IntelSourceInfo {
  id: "pipp" | "pihps" | "sp2kp" | "oisst" | "comtrade" | "bps" | "manual";
  name: string;
  publisher: string;
  url: string;
  /** what the platform collects from it */
  covers: string;
  /** how often the source itself publishes */
  rhythm: string;
  data_class: IntelDataClass;
}

export const INTEL_SOURCES: IntelSourceInfo[] = [
  { id: "pipp", name: "PIPP", publisher: "KKP, Pusat Informasi Pelabuhan Perikanan", url: "https://pipp.kkp.go.id/", covers: "Harga rata-rata ikan yang didaratkan (sekitar 200 jenis, nasional dan per pelabuhan), volume dan nilai pendaratan, kedatangan kapal, lokasi pelabuhan", rhythm: "Harian, mingguan, bulanan", data_class: "official" },
  { id: "pihps", name: "PIHPS", publisher: "Bank Indonesia, Pusat Informasi Harga Pangan Strategis", url: "https://www.bi.go.id/hargapangan", covers: "Daging ayam ras dan telur ayam ras: harga produsen, pedagang besar, pasar modern, dan pasar tradisional per provinsi; rata-rata bulanan nasional sejak 2024; sepuluh pangan strategis per bulan", rhythm: "Tidak aktif: situs Bank Indonesia menolak akses otomatis", data_class: "official" },
  { id: "sp2kp", name: "SP2KP", publisher: "Kementerian Perdagangan, Sistem Pemantauan Pasar Kebutuhan Pokok", url: "https://sisp.kemendag.go.id/", covers: "Harga konsumen nasional harian: ikan kembung, daging ayam ras, telur ayam ras, udang basah, dan delapan pangan pokok lain; riwayat dua tahun", rhythm: "Harian (hari kerja)", data_class: "official" },
  { id: "oisst", name: "NOAA OISST", publisher: "NOAA, Optimum Interpolation Sea Surface Temperature", url: "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg_LonPM180.html", covers: "Suhu permukaan laut harian dan selisihnya dari rata-rata jangka panjang, petak 2° di perairan Indonesia (lapisan peta)", rhythm: "Harian, terlambat sekitar 1–2 hari", data_class: "official" },
  { id: "comtrade", name: "UN Comtrade", publisher: "Perserikatan Bangsa-Bangsa, statistik perdagangan", url: "https://comtradeplus.un.org/", covers: "Ekspor dan impor Indonesia per tahun untuk ikan dan hasil laut (HS 03), daging unggas (0207), dan telur (0407): nilai dan berat", rhythm: "Tahunan, terlambat beberapa bulan", data_class: "official" },
  { id: "bps", name: "BPS WebAPI", publisher: "Badan Pusat Statistik", url: "https://www.bps.go.id/", covers: "Indikator strategis nasional (inflasi dan lainnya) serta tabel produksi perikanan dan peternakan", rhythm: "Mingguan (Senin); aktif setelah kunci BPS dipasang", data_class: "official" },
  { id: "manual", name: "Catatan lelang", publisher: "Dipasaria (dicatat tim)", url: "", covers: "Harga lelang yang dicatat pembeli di Muara Baru", rhythm: "Saat dicatat", data_class: "observation" },
];

export const sourceInfo = (id: string): IntelSourceInfo | undefined => INTEL_SOURCES.find((s) => s.id === id);

/** A series is stale when it is older than twice its rhythm: such values are greyed out and never used in a signal. */
export const STALE_AFTER_DAYS: Record<IntelCadence, number> = { daily: 4, weekly: 14, monthly: 62 };

export const LEVEL_LABEL: Record<IntelLevel, string> = {
  landing: "Pendaratan (nelayan)",
  auction: "Lelang",
  producer: "Produsen",
  wholesale: "Pedagang besar",
  retail_modern: "Pasar modern",
  retail_traditional: "Pasar tradisional",
  consumer: "Konsumen",
  landing_volume: "Volume pendaratan",
  landing_value: "Nilai pendaratan",
  vessel_arrivals: "Kedatangan kapal",
};

export const CLASS_LABEL: Record<IntelDataClass, string> = {
  internal: "Catatan internal",
  official: "Statistik resmi",
  observation: "Pengamatan pasar",
  estimate: "Perkiraan",
  projection: "Proyeksi",
};

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** Deterministic id, so a re-run updates the same series instead of creating a new one. */
export function intelSeriesId(source: string, commodity: string, level: IntelLevel, regionKind: string, regionCode: string, cadence: IntelCadence): string {
  return ["s", source, slug(commodity), level, regionKind, slug(regionCode) || "id", cadence].join(":");
}

export const regionSlug = slug;
