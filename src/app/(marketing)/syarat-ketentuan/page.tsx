// Terms of sale: who sells, how an order, a weighed price, payment, delivery and cancellation work. Written to match what
// the platform actually does (cut-off, final invoice from weighed weight, substitution choice, automatic expiry of unpaid
// orders, terms ladder for restaurants). Have it reviewed by a lawyer before relying on it in a dispute.
import type { Metadata } from "next";
import Link from "@/components/Link";
import { getRepo } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { IMAGES } from "@/lib/content/images";
import { PageHero } from "@/components/site/Sections";
import { LegalDoc, sellerLine, type LegalSection } from "@/components/site/LegalDoc";
import { jam } from "@/lib/format";
import { CLAIM_WINDOW_HOURS } from "@/lib/config";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ title: "Syarat dan ketentuan penjualan", description: "Siapa penjualnya, cara memesan, harga produk timbang dan tagihan akhir, pembayaran, pengiriman, pembatalan, dan penyelesaian keluhan di Dipasaria.", path: "/syarat-ketentuan" });

const UPDATED = { id: "Terakhir diperbarui 5 Desember 2026", en: "Last updated 5 December 2026" };

export default async function SyaratPage() {
  const repo = await getRepo();
  const [s, { locale }] = await Promise.all([repo.getSettings(), getT()]);
  const en = locale === "en";
  const cutoff = jam(s.cutoff_time);
  const seller = sellerLine(s, en);
  const window = s.payment_window_minutes;
  const link = (href: string, label: string) => <Link href={href} className="font-semibold text-gold-ink underline">{label}</Link>;

  const sections: LegalSection[] = en ? [
    { h: "The seller", p: [`dipasaria.com is operated by ${seller}. We are a principal trader: we buy and own the goods before selling them to you, so we answer for their species, size, weight and temperature.`, <>Questions and complaints: {link("/kontak", "our contact page")}.</>] },
    { h: "Orders", p: [
      "You order through the catalogue. An order is placed when you receive an order code; the order page (code plus your WhatsApp number) always shows its current status.",
      `Orders placed before ${cutoff} WIB can be delivered the next day; the delivery days and time slots offered at checkout are the ones available. Each slot has a limited number of deliveries.`,
      "We may decline or cancel an order when the product is not available at the auction, the address is outside our delivery areas, or the order looks like misuse. Anything already paid is then refunded in full.",
    ] },
    { h: "Prices and weight", p: [
      "Prices are in rupiah. Packaged products have a fixed price.",
      "Weighed products (fresh fish, prawns, squid and similar) are sold per kilogram. The total at checkout is an estimate. Your final invoice uses the weight after preparation, line by line, and reaches you before delivery. You pay for what you receive.",
      "The size grade on the product page (for example 500–800 g per fish) describes each piece; natural variation within the grade is normal.",
    ] },
    { h: "Availability and substitutes", p: ["Fresh fish is bought to order at the dawn auction. When a species or size is not available, we follow the choice you made at checkout: a similar size of the same product, a call first, or removing the item. We never substitute a different species without your consent."] },
    { h: "Payment", p: [
      "You pay with the methods shown at checkout (bank transfer or QRIS, and others when offered).",
      window > 0 ? `A household order with a fixed total must be paid within ${window} minutes (the deadline is shown on the order page); an unpaid order is then cancelled automatically and its stock and slot are released.` : "Household orders with a fixed total are paid before delivery.",
      "An order with weighed products is paid after the final invoice.",
      "Business accounts pay in advance for their first orders; payment terms are then agreed per account. While an invoice on terms is overdue, new orders on terms are paused (other payment methods stay available).",
    ] },
    { h: "Delivery", p: [
      "We deliver in insulated boxes in the slot you chose: fresh products at 0–4 °C, frozen products frozen. Please make sure someone can receive the order and store it straight away.",
      "If nobody can receive the order, we contact you to arrange the handover. Fresh products cannot be kept beyond the delivery day.",
    ] },
    { h: "Changes and cancellation", p: [
      `Until ${cutoff} WIB on the day before delivery, you can change or cancel an order free of charge by contacting us.`,
      "After the cut-off your order is on the buying list for the dawn auction; from then on only items that have not yet been bought or prepared can be cancelled.",
    ] },
    { h: "Freshness guarantee", p: [<>Report a problem within {CLAIM_WINDOW_HOURS} hours of delivery and we replace or refund the affected item. The details are on {link("/garansi-pengembalian", "Guarantee and returns")}.</>] },
    { h: "Promo codes", p: ["One code per order. Each code has its own conditions (shown when you apply it), may end at any time and cannot be exchanged for cash."] },
    { h: "Business accounts", p: ["Business accounts are approved by us. Keep your access code confidential: orders placed with it are your orders. We may suspend an account for overdue invoices or misuse."] },
    { h: "Liability", p: ["Our liability for an order is limited to the value of the affected items. We are not responsible for products stored against the instructions on the label after handover."] },
    { h: "Personal data", p: [<>How we use your data is explained in the {link("/privasi", "privacy policy")}.</>] },
    { h: "Law and disputes", p: ["These terms are governed by the laws of the Republic of Indonesia. We first try to settle any dispute by discussion; consumers keep their rights under Law No. 8 of 1999 on Consumer Protection, including going to the Consumer Dispute Settlement Agency (BPSK)."] },
    { h: "Changes to these terms", p: ["We may update these terms. The version published when you place an order applies to that order."] },
  ] : [
    { h: "Penjual", p: [`dipasaria.com dikelola oleh ${seller}. Kami pedagang prinsipal: barang yang kami jual kepada Anda sudah lebih dulu kami beli dan menjadi milik kami. Karena itu, kami bertanggung jawab atas jenis, ukuran, berat, dan suhunya.`, <>Untuk pertanyaan dan keluhan, buka {link("/kontak", "halaman kontak")}.</>] },
    { h: "Pemesanan", p: [
      "Anda memesan melalui katalog. Pesanan tercatat setelah Anda menerima nomor pesanan. Status terbaru pesanan selalu tampil di halaman pesanan, yang dibuka dengan nomor pesanan dan nomor WhatsApp Anda.",
      `Pesanan yang masuk sebelum pukul ${cutoff} WIB dapat dikirim keesokan harinya. Hari dan jam pengiriman yang tersedia adalah yang ditawarkan saat Anda memesan. Setiap jam pengiriman punya kuota terbatas.`,
      "Kami dapat menolak atau membatalkan pesanan bila produk tidak tersedia di lelang, alamat berada di luar wilayah pengiriman, atau pesanan tampak sebagai penyalahgunaan. Bila itu terjadi, semua pembayaran yang sudah masuk kami kembalikan penuh.",
    ] },
    { h: "Harga dan berat", p: [
      "Semua harga dalam rupiah. Produk kemasan memiliki harga tetap.",
      "Produk timbang (ikan segar, udang, cumi, dan sejenisnya) dijual per kg, sehingga total saat Anda memesan masih berupa perkiraan total. Tagihan akhir dihitung dari berat setelah disiapkan, per item, dan kami kirim sebelum pesanan diantar. Anda membayar sesuai yang Anda terima.",
      "Ukuran di halaman produk (misalnya 500–800 g/ekor) berlaku untuk setiap ekor. Variasi alami di dalam rentang ukuran itu wajar.",
    ] },
    { h: "Ketersediaan dan pengganti", p: ["Kami membeli ikan segar sesuai pesanan di lelang subuh. Bila jenis atau ukuran yang Anda pesan tidak tersedia, kami mengikuti pilihan Anda saat memesan: ganti dengan ukuran serupa dari produk yang sama, hubungi Anda dulu, atau hapus item itu. Kami tidak pernah menggantinya dengan jenis ikan lain tanpa persetujuan Anda."] },
    { h: "Pembayaran", p: [
      "Anda membayar dengan metode yang tersedia saat memesan: transfer bank atau QRIS, serta metode lain bila ditawarkan.",
      window > 0 ? `Pesanan rumah tangga dengan total pasti harus dibayar dalam ${window} menit. Batas waktunya tertera di halaman pesanan. Bila belum dibayar sampai batas itu, pesanan batal otomatis, dan stok serta jam pengirimannya dibuka kembali.` : "Pesanan rumah tangga dengan total pasti dibayar sebelum diantar.",
      "Pesanan yang berisi produk timbang dibayar setelah Anda menerima tagihan akhir.",
      "Akun bisnis membayar di muka untuk beberapa pesanan pertama, lalu jangka bayar tempo disepakati per akun. Selama ada tagihan tempo yang lewat jatuh tempo, pesanan baru dengan bayar tempo ditahan. Metode pembayaran lain tetap bisa dipakai.",
    ] },
    { h: "Pengiriman", p: [
      "Pesanan kami antar dalam kotak berinsulasi pada jam pengiriman yang Anda pilih. Produk segar bersuhu 0–4 °C dan produk beku tetap beku. Pastikan ada orang yang menerima pesanan dan langsung menyimpannya.",
      "Bila tidak ada yang bisa menerima, kami menghubungi Anda untuk mengatur serah terima. Produk segar tidak dapat kami simpan melewati hari pengiriman.",
    ] },
    { h: "Perubahan dan pembatalan", p: [
      `Untuk mengubah atau membatalkan pesanan tanpa biaya, hubungi kami paling lambat pukul ${cutoff} WIB sehari sebelum pengiriman.`,
      "Setelah batas pesan, pesanan Anda masuk daftar belanja lelang subuh. Sejak saat itu, hanya produk yang belum dibeli atau belum disiapkan yang dapat dibatalkan.",
    ] },
    { h: "Jaminan kesegaran", p: [<>Laporkan masalah dalam {CLAIM_WINDOW_HOURS} jam setelah pesanan diterima. Kami akan mengganti item yang bermasalah atau mengembalikan dananya. Rinciannya ada di halaman {link("/garansi-pengembalian", "Garansi dan pengembalian")}.</>] },
    { h: "Kode promo", p: ["Satu pesanan hanya dapat memakai satu kode. Setiap kode punya syarat sendiri, yang tampil saat kode dipakai. Kode dapat berakhir sewaktu-waktu dan tidak dapat ditukar dengan uang."] },
    { h: "Akun bisnis", p: ["Setiap akun bisnis harus kami setujui lebih dulu. Jaga kerahasiaan kode akses Anda: pesanan yang dibuat dengan kode itu dianggap pesanan Anda. Kami dapat menangguhkan akun karena tagihan yang lewat jatuh tempo atau karena penyalahgunaan."] },
    { h: "Tanggung jawab", p: ["Tanggung jawab kami atas sebuah pesanan terbatas pada nilai item yang bermasalah. Setelah serah terima, kami tidak bertanggung jawab atas produk yang disimpan tidak sesuai petunjuk pada label."] },
    { h: "Data pribadi", p: [<>Cara kami memakai data Anda dijelaskan dalam {link("/privasi", "kebijakan privasi")}.</>] },
    { h: "Hukum dan sengketa", p: ["Syarat dan ketentuan ini tunduk pada hukum Republik Indonesia. Setiap sengketa kami upayakan selesai lebih dulu secara musyawarah. Hak konsumen menurut UU Nomor 8 Tahun 1999 tentang Perlindungan Konsumen tetap berlaku, termasuk hak mengajukan sengketa ke Badan Penyelesaian Sengketa Konsumen (BPSK)."] },
    { h: "Perubahan syarat", p: ["Kami dapat memperbarui syarat dan ketentuan ini. Setiap pesanan tunduk pada versi yang terbit saat pesanan itu dibuat."] },
  ];

  return (
    <>
      <PageHero eyebrow={en ? "Terms of sale" : "Syarat dan ketentuan"} title={en ? "How buying from Dipasaria works." : "Cara berbelanja di Dipasaria."} icon="snow" image={IMAGES.standards} compact />
      <LegalDoc
        updated={en ? UPDATED.en : UPDATED.id}
        intro={<p>{en ? "Plain-language rules for every order on dipasaria.com, for households and businesses." : "Aturan dalam bahasa sederhana untuk setiap pesanan di dipasaria.com, baik dari rumah tangga maupun usaha."}</p>}
        sections={sections}
        related={[{ href: "/garansi-pengembalian", label: en ? "Guarantee and returns" : "Garansi dan pengembalian" }, { href: "/privasi", label: en ? "Privacy policy" : "Kebijakan privasi" }, { href: "/kontak", label: en ? "Contact" : "Kontak" }]}
      />
    </>
  );
}
