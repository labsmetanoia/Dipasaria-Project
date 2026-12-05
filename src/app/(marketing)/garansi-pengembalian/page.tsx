// Guarantee and returns: the 2-hour freshness guarantee as it actually works on the platform (a report with photos on
// the order page, or WhatsApp; the window runs from the handover time recorded by the courier; replace or refund the
// affected line). Fresh food is not sent back: a photo is enough.
import type { Metadata } from "next";
import Link from "next/link";
import { getRepo } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { IMAGES } from "@/lib/content/images";
import { PageHero } from "@/components/site/Sections";
import { LegalDoc, sellerLine, type LegalSection } from "@/components/site/LegalDoc";
import { CLAIM_WINDOW_HOURS } from "@/lib/config";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ title: "Garansi kesegaran dan pengembalian", description: "Jaminan kesegaran 2 jam Dipasaria: cara melapor, apa yang dijamin, penggantian atau pengembalian uang, dan pengecualiannya.", path: "/garansi-pengembalian" });

export default async function GaransiPage() {
  const repo = await getRepo();
  const [s, { locale }] = await Promise.all([repo.getSettings(), getT()]);
  const en = locale === "en";
  const h = CLAIM_WINDOW_HOURS;
  const link = (href: string, label: string) => <Link href={href} className="font-semibold text-gold-ink underline">{label}</Link>;

  const sections: LegalSection[] = en ? [
    { h: "What we guarantee", p: [`If something is wrong with your order, tell us within ${h} hours of delivery and we put it right. The guarantee covers a product that is not fresh on arrival, the wrong product, species or size, a weight lower than on your final invoice, damaged packaging, and a missing item.`] },
    { h: "How to report", p: [
      <>Open your order page ({link("/pesanan", "track an order")} with the order code and your WhatsApp number) and use “Report a problem”: choose the items, the reason, and add photos. You can also send the photos to us on WhatsApp.</>,
      `The ${h} hours start at the handover time recorded by our courier, which is shown on your order page.`,
    ] },
    { h: "What happens next", p: [
      "We look at your report the same day. You choose what suits you: a replacement on the next delivery, or a refund for the affected items.",
      "Refunds are paid by bank transfer, or another method we agree with you. The decision and any refund amount are shown on your order page.",
    ] },
    { h: "No need to send anything back", p: ["Fresh and frozen food is not returned. Photos are enough; please keep the product chilled until we reply, in case we ask to collect it."] },
    { h: "What the guarantee does not cover", p: [
      `Reports after ${h} hours; products stored against the label instructions after handover; personal taste; natural variation within the stated size grade; and weight differences already settled by the final invoice (you pay for the weighed weight).`,
    ] },
    { h: "Limits", p: [<>Replacement or refund covers the affected items, up to their invoiced value. The full rules of sale are in the {link("/syarat-ketentuan", "terms of sale")}. Seller: {sellerLine(s, true)}.</>] },
  ] : [
    { h: "Yang kami jamin", p: [`Bila ada yang tidak beres dengan pesanan Anda, beri tahu kami dalam ${h} jam setelah pesanan diterima dan kami selesaikan. Jaminan ini mencakup produk yang tidak segar saat tiba, produk, jenis, atau ukuran yang salah, berat yang kurang dari tagihan akhir, kemasan yang rusak, dan item yang tidak terkirim.`] },
    { h: "Cara melapor", p: [
      <>Buka halaman pesanan Anda ({link("/pesanan", "lacak pesanan")} dengan nomor pesanan dan nomor WhatsApp Anda) lalu pilih “Laporkan masalah”: pilih item, alasan, dan lampirkan foto. Anda juga dapat mengirim foto melalui WhatsApp kami.</>,
      `Waktu ${h} jam dihitung sejak serah terima yang dicatat kurir kami, dan tertera di halaman pesanan Anda.`,
    ] },
    { h: "Setelah Anda melapor", p: [
      "Kami memeriksa laporan Anda pada hari yang sama. Anda memilih yang paling sesuai: penggantian pada pengiriman berikutnya, atau pengembalian uang untuk item yang bermasalah.",
      "Pengembalian uang melalui transfer bank, atau metode lain yang kita sepakati. Keputusan dan jumlah pengembalian tertera di halaman pesanan Anda.",
    ] },
    { h: "Tidak perlu mengembalikan barang", p: ["Produk segar dan beku tidak dikembalikan. Foto sudah cukup; simpan produk tetap dingin sampai kami membalas, bila kami perlu mengambilnya."] },
    { h: "Yang tidak termasuk jaminan", p: [
      `Laporan setelah ${h} jam; produk yang disimpan tidak sesuai petunjuk label setelah serah terima; selera pribadi; variasi alami di dalam rentang ukuran yang tertulis; serta selisih berat yang sudah diperhitungkan di tagihan akhir (Anda membayar berat hasil timbangan).`,
    ] },
    { h: "Batas", p: [<>Penggantian atau pengembalian uang berlaku untuk item yang bermasalah, sampai sebesar nilai tagihannya. Aturan lengkap ada di {link("/syarat-ketentuan", "syarat dan ketentuan")}. Penjual: {sellerLine(s, false)}.</>] },
  ];

  return (
    <>
      <PageHero eyebrow={en ? "Guarantee and returns" : "Garansi dan pengembalian"} title={en ? `Something wrong? Tell us within ${h} hours.` : `Ada yang tidak beres? Beri tahu kami dalam ${h} jam.`} icon="snow" image={IMAGES.standards} compact />
      <LegalDoc
        updated={en ? "Last updated 5 December 2026" : "Terakhir diperbarui 5 Desember 2026"}
        intro={<p>{en ? "Buying fish without seeing it takes trust. This guarantee is how we earn it." : "Membeli ikan tanpa melihatnya membutuhkan kepercayaan. Jaminan ini adalah cara kami menjaganya."}</p>}
        sections={sections}
        related={[{ href: "/syarat-ketentuan", label: en ? "Terms of sale" : "Syarat dan ketentuan" }, { href: "/privasi", label: en ? "Privacy policy" : "Kebijakan privasi" }, { href: "/pesanan", label: en ? "Track an order" : "Lacak pesanan" }]}
      />
    </>
  );
}
