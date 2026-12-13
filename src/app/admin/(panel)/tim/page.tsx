// The team: who can sign in to the back-office with a WhatsApp code, and in which role. Owner only.
import { requireAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { TeamAdmin } from "@/components/admin/TeamAdmin";
import { ROLE_DESC, ROLE_LABEL } from "@/lib/roles";
import { otpChannel } from "@/lib/customer";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  await requireAdmin();
  const staff = await (await getRepo()).listStaff();
  const channel = otpChannel();
  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Akses</p>
        <h1 className="text-2xl text-ocean-900">Tim</h1>
        <p className="max-w-3xl text-sm text-mute">Pengemas, kurir, dan bagian keuangan masuk dengan kode WhatsApp yang dikirim ke nomor yang Anda daftarkan di sini. Mereka hanya melihat bagian panel sesuai perannya. Sesi berlaku 12 jam. Bila perannya diubah atau ia dinonaktifkan, anggota itu langsung keluar dari panel. Setiap perubahan harga, pembayaran, berat, dan pengaturan tercatat di Aktivitas.</p>
        {channel !== "whatsapp" && <p className="mt-2 max-w-3xl bg-sand-50 px-3 py-2 text-sm">{channel === "demo" ? "Mode demo: kode masuk ditampilkan di layar Masuk, tidak dikirim ke WhatsApp." : "WhatsApp Cloud API belum diatur, jadi tim belum bisa menerima kode masuk. Lihat Sistem."}</p>}
      </div>
      <dl className="grid gap-3 md:grid-cols-3">
        {(Object.keys(ROLE_DESC) as Array<keyof typeof ROLE_DESC>).map((r) => (
          <div key={r} className="card p-4"><dt className="font-semibold text-ocean-900">{ROLE_LABEL[r]}</dt><dd className="mt-1 text-xs text-ink/80">{ROLE_DESC[r]}</dd></div>
        ))}
      </dl>
      <TeamAdmin staff={staff} />
    </div>
  );
}
