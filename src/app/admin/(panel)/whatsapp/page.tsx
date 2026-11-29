import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { waApiEnabled } from "@/lib/notify/service";
import { WaList } from "@/components/admin/WaList";
import { channelStats } from "@/lib/notify/channels";
import { pushEnabled } from "@/lib/notify/push";
import { nowJakarta, rupiah } from "@/lib/format";

export const metadata = { title: "Pesan WhatsApp" };

export default async function WhatsAppPage() {
  await requireAdmin("messages");
  const repo = await getRepo();
  const api = waApiEnabled();
  // this month (Jakarta time): WhatsApp messages sent and those that went out as app notifications instead
  const monthStart = new Date(Date.parse(`${nowJakarta().date.slice(0, 8)}01T00:00:00+07:00`)).toISOString();
  const [todo, recent, month, settings, subs] = await Promise.all([repo.listWaRecent(100, ["manual", "failed", "queued", "sending"]), repo.listWaRecent(40, ["sent", "pushed", "skipped"]), repo.waStatusesSince(monthStart), repo.getSettings(), repo.countPushSubscriptions()]);
  const st = channelStats(month, settings.wa_cost_idr);
  return (
    <div className="space-y-5">
      <div><p className="eyebrow">Pesan WA</p><h1 className="text-2xl text-ocean-900">Pesan WhatsApp ke pelanggan</h1></div>
      <p className={`px-4 py-3 text-sm ${api ? "bg-success-50 text-success-600" : "bg-warn-50 text-warn-600"}`}>
        {api ? "WhatsApp Cloud API aktif: pesan dikirim otomatis. Yang gagal tampil di bawah untuk dikirim ulang atau dikirim manual." : "WhatsApp Cloud API belum diatur. Pesan otomatis tetap disiapkan di sini: ketuk “Kirim via WhatsApp”, lalu tekan kirim di WhatsApp. Lihat README untuk mengaktifkan pengiriman otomatis."}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-channel-stats>
        <div className="card p-3"><p className="text-xs text-mute">WhatsApp otomatis bulan ini</p><p className="text-xl font-bold">{st.wa}</p><p className="text-xs text-mute">perkiraan {rupiah(st.waCost)}</p></div>
        <div className="card p-3"><p className="text-xs text-mute">Lewat notifikasi aplikasi</p><p className="text-xl font-bold">{st.pushed}</p><p className="text-xs text-success-600">hemat {rupiah(st.saved)}</p></div>
        <div className="card p-3"><p className="text-xs text-mute">Manual lewat wa.me (dikirim atau menunggu)</p><p className="text-xl font-bold">{st.manual}</p><p className="text-xs text-mute">tanpa biaya API</p></div>
        <div className="card p-3"><p className="text-xs text-mute">Perangkat dengan notifikasi</p><p className="text-xl font-bold">{subs.browsers}</p><p className="text-xs text-mute">{pushEnabled() ? `${subs.phones} akun pelanggan` : "notifikasi belum aktif"}</p></div>
      </div>
      <p className="text-xs text-mute">Perkiraan memakai Rp{settings.wa_cost_idr.toLocaleString("id-ID")} per pesan WhatsApp (ubah di Pengaturan). Saluran tiap jenis pesan diatur di Pengaturan.</p>
      <div className="card p-4">
        <p className="font-semibold text-ocean-900">Perlu dikirim ({todo.length})</p>
        <div className="mt-2"><WaList messages={todo} apiEnabled={api} showOrder empty="Tidak ada pesan yang menunggu." /></div>
      </div>
      <div className="card p-4">
        <p className="font-semibold text-ocean-900">Terakhir: lewat WhatsApp, lewat notifikasi, atau dilewati</p>
        <div className="mt-2"><WaList messages={recent} apiEnabled={api} showOrder empty="Belum ada pesan." /></div>
      </div>
    </div>
  );
}
