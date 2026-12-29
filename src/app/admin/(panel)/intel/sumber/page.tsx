import { ExternalLink } from "lucide-react";
import { getRepo } from "@/lib/data";
import { loadIntel } from "@/lib/intel/view";
import { INTEL_SOURCES } from "@/lib/intel/sources";
import { PIHPS_COMMODITIES, pihpsEnabled } from "@/lib/intel/pihps";
import { SP2KP_VARIANTS } from "@/lib/intel/sp2kp";
import { RunNow } from "@/components/admin/intel/RunNow";
import { LinksEditor, type LinkRow, type Option } from "@/components/admin/intel/LinksEditor";
import { TransportForm } from "@/components/admin/intel/TransportForm";
import { ClassBadge } from "@/components/admin/intel/Labels";
import { Badge } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const STATUS = { ok: { label: "Berhasil", tone: "success" as const }, empty: { label: "Kosong", tone: "neutral" as const }, error: { label: "Gagal", tone: "coral" as const } };

export default async function IntelSourcesPage() {
  const repo = await getRepo();
  const [d, settings] = await Promise.all([loadIntel(repo), repo.getSettings()]);
  const rows: LinkRow[] = d.products.filter((p) => p.is_active && p.category_id !== "c_paket" && p.category_id !== "c_bumbu").map((p) => ({ id: p.id, name: p.name, links: (d.links.get(p.id)?.links ?? []).map((l) => ({ source_id: l.source_id, commodity_key: l.commodity_key, label: l.label })), suggested: d.links.get(p.id)?.suggested ?? true }));
  const options: Option[] = [
    ...d.species.map((s) => ({ source_id: "pipp", commodity_key: s.key, label: `${s.name}${s.latin ? ` (${s.latin})` : ""}` })),
    ...(pihpsEnabled() ? PIHPS_COMMODITIES : []).map((c) => ({ source_id: "pihps", commodity_key: c.key, label: c.name })),
    ...SP2KP_VARIANTS.map((v) => ({ source_id: "sp2kp", commodity_key: v.key, label: v.name })),
  ];
  return (
    <div className="space-y-5">
      <section className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-ocean-900">Sumber</h2><p className="text-sm text-mute">Data diambil otomatis setiap hari pukul 18.10 WIB, dan tugas yang gagal dicoba lagi pukul 20.10.</p></div>
          <RunNow />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="py-1 pr-2">Sumber</th><th className="py-1 pr-2">Yang diambil</th><th className="py-1 pr-2">Irama</th><th className="py-1">Jenis data</th></tr></thead>
            <tbody className="divide-y divide-line">
              {INTEL_SOURCES.map((s) => (
                <tr key={s.id} data-source-row={s.id}>
                  <td className="py-2 pr-2 align-top"><span className="font-semibold">{s.name}</span><br /><span className="text-xs text-mute">{s.publisher}</span>{s.url && <><br /><a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs underline">Buka sumber<ExternalLink className="h-3 w-3" /></a></>}</td>
                  <td className="py-2 pr-2 align-top">{s.covers}</td>
                  <td className="py-2 pr-2 align-top whitespace-nowrap">{s.rhythm}</td>
                  <td className="py-2 align-top"><ClassBadge c={s.data_class} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-mute">PIPP dan SP2KP tidak menerbitkan ketentuan penggunaan API. Bank Indonesia (PIHPS) menolak akses otomatis, jadi datanya tidak lagi diambil; harga ayam, telur, dan pangan pokok kini dari Kementerian Perdagangan. Angkanya hanya dipakai di back-office ini, selalu dengan nama sumber dan tautannya.</p>
      </section>

      <section className="card p-4">
        <h2 className="text-ocean-900">Riwayat pengambilan, 14 hari</h2>
        {d.fetches.length === 0 ? <p className="mt-1 text-sm text-mute">Belum pernah diambil.</p> : (
          <div className="mt-2 max-h-80 overflow-auto">
            <table className="w-full min-w-[560px] text-xs" data-fetch-log>
              <thead className="sticky top-0 bg-white"><tr className="border-b border-line text-left text-mute"><th className="py-1 pr-2">Waktu</th><th className="py-1 pr-2">Tugas</th><th className="py-1 pr-2">Hasil</th><th className="py-1 pr-2 text-right">Baris</th><th className="py-1">Keterangan</th></tr></thead>
              <tbody className="divide-y divide-line">
                {d.fetches.map((f) => <tr key={`${f.task}|${f.run_date}`}><td className="py-1 pr-2 whitespace-nowrap">{formatDateTime(f.at)}</td><td className="py-1 pr-2 font-mono">{f.task}</td><td className="py-1 pr-2"><Badge tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Badge></td><td className="py-1 pr-2 text-right">{f.rows}</td><td className="py-1">{f.error ?? ""}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card p-4">
        <h2 className="text-ocean-900">Asumsi</h2>
        <p className="mt-1 text-sm text-mute">Dipakai untuk sinyal selisih harga ayam dan telur antara produsen di provinsi dekat Jakarta dan pedagang besar Jakarta. Isi dengan ongkos angkut nyata bila sudah ada penawaran.</p>
        <div className="mt-2"><TransportForm value={settings.intel_transport_per_kg ?? 2000} /></div>
      </section>

      <section className="card p-4">
        <h2 className="text-ocean-900">Produk dan sumber harganya</h2>
        <p className="mt-1 text-sm text-mute">Saran otomatis dibuat dari nama ilmiah produk dan hanya bila cocok jelas. Periksa lalu simpan; produk tanpa sumber tidak masuk grafik dan sinyal. Daftar jenis ikan PIPP muncul setelah pengambilan pertama.</p>
        <div className="mt-3"><LinksEditor rows={rows} options={options} /></div>
      </section>
    </div>
  );
}
