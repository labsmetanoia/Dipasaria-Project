import type { Metadata } from "next";
import { BRAND } from "@/lib/config";
import { getT } from "@/lib/i18n/server";
import { getRepo } from "@/lib/data";
import { IMAGES } from "@/lib/content/images";
import { PageHero } from "@/components/site/Sections";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ title: "Kebijakan privasi", description: "Data apa yang Dipasaria kumpulkan saat Anda memesan, untuk apa dipakai, berapa lama disimpan, dan cara meminta data Anda diubah atau dihapus sesuai UU PDP.", path: "/privasi" });

const copy = (legalName: string) => ({
  id: {
    eyebrow: "Kebijakan privasi",
    title: "Data Anda hanya kami pakai untuk mengantar pesanan.",
    body: [
      `${legalName} mengumpulkan nama, nomor WhatsApp, alamat pengiriman, dan riwayat pesanan Anda. Kami memakai data itu untuk memproses, mengantar, dan menagih pesanan, serta untuk menghubungi Anda tentang pesanan. Dasar hukum pemrosesannya adalah pelaksanaan perjanjian jual beli, sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi.`,
      "Data disimpan di basis data yang kami kendalikan di penyedia layanan cloud, dan dienkripsi saat dikirim maupun saat disimpan. Hanya pemilik usaha dan staf yang ditunjuk yang dapat membuka panel pengelola. Kami tidak menjual atau membagikan data Anda kepada pihak ketiga, kecuali nama, alamat, dan nomor telepon yang diperlukan mitra kurir untuk mengantar pesanan.",
      "Untuk melacak pesanan, diperlukan nomor pesanan dan nomor WhatsApp yang dipakai saat memesan. Dengan begitu, orang lain tidak dapat melihat pesanan Anda. Pemilik akun bisnis masuk dengan kode akses, yang dapat kami ganti kapan saja atas permintaan Anda.",
      "Anda dapat meminta salinan, perbaikan, atau penghapusan data Anda lewat WhatsApp kami. Riwayat transaksi yang diperlukan untuk kewajiban perpajakan tetap kami simpan sesuai ketentuan yang berlaku.",
      "Data akun dan alamat kami simpan selama akun Anda dipakai. Data itu kami hapus saat Anda menghapus akun (langsung dari halaman Akun) atau meminta kami menghapusnya. Foto laporan garansi dan foto timbangan disimpan bersama pesanannya, sedangkan catatan transaksi disimpan selama diwajibkan peraturan perpajakan.",
      "Bila terjadi kebocoran data pribadi, kami memberi tahu Anda dan otoritas yang berwenang secara tertulis, paling lambat 3 × 24 jam setelah kami mengetahuinya, sesuai UU PDP. Pemberitahuan itu menyebutkan data yang terdampak dan langkah yang kami ambil.",
      "Situs ini menyimpan keranjang belanja, pilihan bahasa, dan data pengiriman terakhir di perangkat Anda sendiri, agar pesanan berikutnya lebih cepat. Data itu baru terkirim ke kami saat Anda menekan tombol Buat pesanan.",
      "Untuk mengetahui bagian toko yang perlu diperbaiki, kami menghitung jumlah kunjungan per langkah: membuka toko, melihat produk, menambah ke keranjang, dan membuka halaman Pengiriman dan pembayaran. Kami hanya menyimpan angka harian. Tidak ada cookie pelacak, alamat IP, identitas pengunjung, atau pelacak pihak ketiga.",
    ],
  },
  en: {
    eyebrow: "Privacy policy",
    title: "Your data is used to deliver your order, and nothing else.",
    body: [
      `${legalName} collects your name, WhatsApp number, delivery address and order history to process, deliver and invoice orders and to contact you about them. The legal basis is performance of the sales contract, under Indonesia's Law No. 27 of 2022 on Personal Data Protection.`,
      "Data is stored in a database we control at a cloud provider, encrypted in transit and at rest. Only the business owner and designated staff can access the administration panel. We do not sell or share your data with third parties, except the name, address and phone number a courier partner needs for delivery.",
      "Order tracking requires the order number and the WhatsApp number used when ordering, so nobody else can see your order. Business accounts sign in with an access code we can change at any time on request.",
      "You may request a copy, correction or deletion of your data through our WhatsApp. Transaction records required for tax obligations are kept as the law requires.",
      "Account and address data is kept while you use your account, and deleted when you delete the account (directly from the Account page) or ask us to. Guarantee-report photos and weighing photos are kept with their order. Transaction records are kept as long as tax rules require.",
      "If personal data is ever breached, we notify you and the competent authority in writing within 3 × 24 hours of learning of it, as the Personal Data Protection Law requires, with what data was affected and what we are doing about it.",
      "This site stores your cart, language choice and last delivery details on your own device to speed up the next order; that data is not sent to us until you press the order button.",
      "To learn which parts of the shop need improving, we count visits per step (opening the shop, viewing a product, adding to the cart, checkout). Only daily totals are stored: no tracking cookie, IP address or visitor identity, and no third-party tracker.",
    ],
  },
});

export default async function PrivasiPage() {
  const [{ locale }, settings] = await Promise.all([getT(), (await getRepo()).getSettings()]);
  const c = copy(settings.legal_name || BRAND.legalName)[locale];
  return (
    <>
      <PageHero eyebrow={c.eyebrow} title={c.title} icon="snow" image={IMAGES.standards} compact />
      <section className="container-x py-16"><div className="mx-auto max-w-2xl space-y-5 font-sans text-[16px] leading-[1.75] text-ink/85">{c.body.map((p, i) => <p key={i}>{p}</p>)}</div></section>
    </>
  );
}
