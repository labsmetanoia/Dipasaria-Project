import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { SITE_URL } from "@/lib/config";
import { formatDateTime, isPlaceholderWhatsApp } from "@/lib/format";
import { turnstileEnabled } from "@/lib/guard";
import { SystemActions, ResolveButton } from "@/components/admin/SystemActions";
import { getGateway } from "@/lib/payments/gateway";
import { waApiEnabled } from "@/lib/notify/service";
import { backupState, BACKUP_MAX_AGE_HOURS } from "@/lib/backup";
import { otpChannel } from "@/lib/customer";
import { pushEnabled } from "@/lib/notify/push";
import { readerConfigured, READER_MODEL } from "@/lib/orderReaderAi";
import { contentsCurrent } from "@/lib/curated";

export const metadata = { title: "Sistem" };

type Check = { label: string; ok: boolean | "warn"; detail: string };

const JOB_LABEL: Record<string, string> = { intel: "Pengumpulan data intelijen pasar", backup: "Cadangan database harian", expire_unpaid: "Pembatalan otomatis pesanan belum dibayar", standing_orders: "Pesanan rutin restoran" };

export default async function SystemPage() {
  await requireAdmin();
  const repo = await getRepo();
  const [dbOk, settings, errors, jobs, products] = await Promise.all([
    repo.ping().catch(() => false),
    repo.getSettings(),
    repo.listErrors({ limit: 100 }),
    repo.listJobs(),
    repo.getProducts().catch(() => []),
  ]);
  const staleBoxes = products.filter((p) => p.curated && !contentsCurrent(p));
  const bankPlaceholder = !settings.bank_account || /^0+$/.test(settings.bank_account.replace(/\D/g, ""));
  const checks: Check[] = [
    { label: "Database", ok: dbOk, detail: dbOk ? (repo.mode === "supabase" ? "Supabase terhubung" : "Mode demo (data di memori, hilang saat server dimulai ulang)") : "Database tidak menjawab" },
    { label: "Perlindungan bot", ok: turnstileEnabled() ? true : "warn", detail: turnstileEnabled() ? "Cloudflare Turnstile aktif di halaman pembayaran, masuk, dan pendaftaran. Batas percobaan aktif" : "Batas percobaan aktif. Turnstile belum diatur: isi TURNSTILE_SITE_KEY dan TURNSTILE_SECRET_KEY" },
    { label: "Notifikasi error", ok: process.env.ALERT_WEBHOOK_URL ? true : "warn", detail: process.env.ALERT_WEBHOOK_URL ? "Error baru dikirim ke chat (ALERT_WEBHOOK_URL)" : "Belum diatur: error hanya terlihat di halaman ini. Isi ALERT_WEBHOOK_URL (misalnya bot Telegram)" },
    { label: "Jadwal otomatis", ok: process.env.CRON_SECRET ? true : false, detail: process.env.CRON_SECRET ? "CRON_SECRET diatur" : "CRON_SECRET belum diatur: pesanan rutin tidak diproses otomatis" },
    { label: "Nomor WhatsApp bisnis", ok: isPlaceholderWhatsApp(settings.whatsapp_number) ? false : true, detail: isPlaceholderWhatsApp(settings.whatsapp_number) ? "Masih nomor contoh (+62 811-0000-0000), jadi tombol WhatsApp disembunyikan di situs. Tagihan akhir, laporan garansi, dan pertanyaan pelanggan tidak bisa sampai ke Anda. Isi nomor asli di Pengaturan" : `+${settings.whatsapp_number}: dipakai di semua tombol WhatsApp di situs` },
    ...(staleBoxes.length ? [{ label: "Kotak Pilihan Pedagang", ok: "warn" as const, detail: `${staleBoxes.map((p) => p.name).join(", ")}: isi minggu ini belum ditulis atau sudah lebih dari 7 hari, jadi belum bisa dipesan. Tulis isinya di Belanja subuh` }] : []),
    { label: "Rekening bank", ok: bankPlaceholder ? false : true, detail: bankPlaceholder ? "Masih nomor contoh (0000000000). Ganti di Pengaturan sebelum menerima pesanan" : `${settings.bank_name} ${settings.bank_account}` },
    { label: "QRIS", ok: settings.qris_image_url ? true : "warn", detail: settings.qris_image_url ? "Gambar QRIS diatur" : "Belum ada gambar QRIS. Pelanggan yang memilih QRIS hanya melihat petunjuk" },
    { label: "QRIS otomatis", ok: getGateway()?.name === "midtrans" ? true : "warn", detail: getGateway()?.name === "midtrans" ? `${getGateway()!.label}: QR sesuai nominal, lunas otomatis. URL notifikasi: ${SITE_URL}/api/payments/midtrans` : getGateway() ? "Gateway demo aktif (tanpa uang sungguhan). Isi MIDTRANS_SERVER_KEY untuk pembayaran nyata" : "Belum diatur: pelanggan yang memilih QRIS memakai gambar QRIS statis dan konfirmasi manual. Isi MIDTRANS_SERVER_KEY" },
    { label: "WhatsApp otomatis ke pelanggan", ok: waApiEnabled() ? true : "warn", detail: waApiEnabled() ? "WhatsApp Cloud API aktif: pesan terkirim otomatis (lihat menu Pesan WA)" : "Belum diatur: pesan disiapkan di menu Pesan WA untuk dikirim manual. Isi WHATSAPP_TOKEN dan WHATSAPP_PHONE_NUMBER_ID" },
    (() => {
      const b = backupState(jobs);
      const when = b.last ? `${formatDateTime(b.last.last_at)} WIB` : "";
      if (b.state === "ok") return { label: "Cadangan harian", ok: true as const, detail: `Terakhir ${when}: ${b.last!.result}` };
      if (b.state === "none") return { label: "Cadangan harian", ok: (repo.mode === "supabase" ? false : "warn") as Check["ok"], detail: "Belum ada cadangan tercatat. Aktifkan workflow “Daily database backup” di GitHub (README → Daily backups)" };
      if (b.state === "failed") return { label: "Cadangan harian", ok: false as const, detail: `Cadangan terakhir gagal (${when}). ${b.last!.result}` };
      return { label: "Cadangan harian", ok: false as const, detail: `Cadangan terakhir ${when}, lebih dari ${BACKUP_MAX_AGE_HOURS} jam lalu. Periksa GitHub → Actions` };
    })(),
    { label: "Akun pelanggan (masuk dengan WhatsApp)", ok: otpChannel() === "whatsapp" ? true : "warn", detail: otpChannel() === "whatsapp" ? "Kode masuk dikirim lewat template WhatsApp dipasaria_kode_masuk" : otpChannel() === "demo" ? "Mode demo: kode ditampilkan di layar" : "Belum tersedia: perlu WhatsApp Cloud API dan template autentikasi dipasaria_kode_masuk. Pelanggan tetap bisa memesan sebagai tamu" },
    { label: "Notifikasi aplikasi (gratis, pengganti sebagian WhatsApp)", ok: process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? true : "warn", detail: process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? "Kunci VAPID terpasang. Pelanggan dapat menyalakan notifikasi di halaman pesanan dan halaman akun" : pushEnabled() ? "Mode demo: kunci sementara dibuat saat server dimulai (langganan hilang saat server dimulai ulang). Untuk produksi, buat kunci dengan npx web-push generate-vapid-keys dan isi VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT" : "Belum aktif: buat kunci dengan npx web-push generate-vapid-keys, lalu isi VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY dan VAPID_SUBJECT (mailto:alamat email toko). Selama belum aktif, semua kabar dikirim lewat WhatsApp" },
    { label: "Pembaca pesanan WhatsApp (Claude)", ok: readerConfigured() ? true : "warn", detail: readerConfigured() ? `Aktif dengan ${READER_MODEL}; biaya per pesan tercatat di Aktivitas` : "Belum aktif: buat kunci API di console.anthropic.com, lalu isi ANTHROPIC_API_KEY. Selama belum aktif, pesanan dari WhatsApp disusun manual di halaman yang sama" },
    { label: "Batas waktu pembayaran", ok: true, detail: settings.payment_window_minutes > 0 ? `${settings.payment_window_minutes} menit untuk pesanan rumah tangga yang dibayar dengan transfer atau QRIS` : "Nonaktif (0): pesanan belum dibayar tidak dibatalkan otomatis" },
  ];
  const tone = (ok: Check["ok"]) => (ok === true ? "bg-success-50 text-success-600" : ok === "warn" ? "bg-warn-50 text-warn-600" : "bg-coral-50 text-gold-ink");
  const word = (ok: Check["ok"]) => (ok === true ? "Baik" : ok === "warn" ? "Perlu diatur" : "Perlu tindakan");

  return (
    <div className="space-y-5">
      <div><p className="eyebrow">Sistem</p><h1 className="text-2xl text-ocean-900">Kondisi sistem dan error</h1></div>

      <div className="card divide-y divide-line">
        {checks.map((c) => (
          <div key={c.label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
            <div><p className="font-semibold">{c.label}</p><p className="text-mute">{c.detail}</p></div>
            <span className={`px-2 py-0.5 text-[11px] font-semibold ${tone(c.ok)}`}>{word(c.ok)}</span>
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-4 text-sm">
          <p className="font-semibold text-ocean-900">Tugas terjadwal</p>
          <ul className="mt-2 space-y-1.5">
            {["backup", "expire_unpaid", "standing_orders", "intel"].map((j) => { const r = jobs.find((x) => x.job === j); return (
              <li key={j} className="flex flex-wrap justify-between gap-2"><span>{JOB_LABEL[j]}</span><span className="text-mute">{r ? `${formatDateTime(r.last_at)} WIB · ${r.result}` : "Belum pernah berjalan"}</span></li>); })}
          </ul>
          <SystemActions />
        </div>
        <div className="card p-4 text-sm">
          <p className="font-semibold text-ocean-900">Pemantauan uptime</p>
          <p className="mt-1 text-mute">Daftarkan alamat ini di layanan pemantau gratis (misalnya UptimeRobot, cek tiap 5 menit). Jawaban 200 berarti toko dan database berjalan.</p>
          <p className="mt-2 break-all font-mono text-xs">{SITE_URL}/api/health</p>
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <p className="font-semibold text-ocean-900">Error belum ditangani ({errors.length})</p>
          {errors.length > 0 && <ResolveButton fingerprints="all" label="Tandai semua selesai" />}
        </div>
        {errors.length === 0 ? <p className="px-4 py-6 text-sm text-mute">Tidak ada error. Error dari server dan browser pelanggan akan muncul di sini, dikelompokkan per jenis.</p> : (
          <ul className="divide-y divide-line">
            {errors.map((e) => (
              <li key={e.fingerprint} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium">{e.message}</p>
                    <p className="text-xs text-mute">{e.source === "client" ? "Browser" : e.source === "job" ? "Tugas terjadwal" : e.source === "action" ? "Aksi" : "Server"}{e.path ? ` · ${e.path}` : ""} · {e.count}× · pertama {formatDateTime(e.first_at)}, terakhir {formatDateTime(e.last_at)} WIB{e.digest ? ` · ref ${e.digest}` : ""}</p>
                  </div>
                  <ResolveButton fingerprints={[e.fingerprint]} label="Selesai" />
                </div>
                {e.detail && <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-gold-ink">Detail teknis</summary><pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all bg-sand-100 p-2 text-[11px]">{e.detail}</pre></details>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
