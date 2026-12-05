import type { Metadata } from "next";
import { MessageCircle, Instagram, MapPin, Clock } from "lucide-react";
import { getRepo } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { IMAGES } from "@/lib/content/images";
import { PageHero, Band } from "@/components/site/Sections";
import { ContactForm } from "@/components/site/ContactForm";
import { jam, waLink } from "@/lib/format";
import { fmt } from "@/lib/i18n/dict";
import { pageMeta } from "@/lib/seo";
import { publicSettings } from "@/lib/contact";

export const metadata: Metadata = pageMeta({ title: "Kontak dan WhatsApp", description: "Satu nomor WhatsApp untuk pertanyaan pesanan, keluhan, dan kerja sama. Jam layanan, wilayah pengiriman, serta cara menghubungi Dipasaria.", path: "/kontak" });

export default async function KontakPage() {
  const repo = await getRepo();
  const [raw, areas] = await Promise.all([repo.getSettings(), repo.getAreas()]);
  const settings = publicSettings(raw);
  // the delivery areas that are actually switched on, so the page stays true when the route is narrowed or widened
  const zones = areas.filter((a) => a.is_active).map((a) => a.name.split("(")[0].trim()).join(", ");
  const { locale, t } = await getT();
  const c = locale === "en"
    ? { eyebrow: "Contact", title: "WhatsApp is our front desk.", sub: "Orders are best placed through the catalogue so price, weight and slot are recorded; for questions, complaints and supplier partnerships, reach us here.", base: "Operations base", baseSub: zones ? `Delivering to: ${zones}.` : "", hours: "Service hours", hoursSub: `Orders accepted 24 hours; cut-off ${settings.cutoff_time} WIB. WhatsApp replies 08:00–21:00.`, form: "Send a message" }
    : { eyebrow: "Kontak", title: "Satu nomor WhatsApp untuk pertanyaan, keluhan, dan kerja sama.", sub: "Pesanan sebaiknya dibuat melalui katalog agar harga, berat, dan jam pengiriman tercatat. Untuk pertanyaan, keluhan atau kerja sama pemasok, silakan hubungi kami di sini.", base: "Pusat operasional", baseSub: zones ? `Wilayah pengiriman: ${zones}.` : "", hours: "Jam layanan", hoursSub: `Pesanan diterima 24 jam, dengan batas pemesanan pukul ${jam(settings.cutoff_time)} WIB. Pesan WhatsApp kami balas pukul 08.00–21.00 WIB.`, form: "Kirim pesan" };
  return (
    <>
      <PageHero eyebrow={c.eyebrow} title={c.title} sub={c.sub} icon="squid" image={IMAGES.market} />
      <Band>
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
            {settings.whatsapp_number ? <a href={waLink(settings.whatsapp_number, fmt(t.common.chatDefault, { store: settings.store_name }))} target="_blank" rel="noreferrer" className="card flex items-start gap-4 p-6 hover:border-ocean-950"><MessageCircle className="h-6 w-6 text-gold-ink" /><div><p className="font-display text-[1.3rem] font-bold uppercase">WhatsApp</p><p className="mt-1 text-sm text-mute">+{settings.whatsapp_number}</p></div></a> : <div className="card flex items-start gap-4 p-6" data-wa-pending><MessageCircle className="h-6 w-6 text-mute" /><div><p className="font-display text-[1.3rem] font-bold uppercase">WhatsApp</p><p className="mt-1 text-sm text-mute">{locale === "en" ? "Our business number is being set up and will appear here shortly." : "Nomor bisnis kami sedang disiapkan dan segera tampil di sini."}</p></div></div>}
            {settings.instagram && <a href={`https://instagram.com/${settings.instagram}`} target="_blank" rel="noreferrer" className="card flex items-start gap-4 p-6 hover:border-ocean-950"><Instagram className="h-6 w-6 text-gold-ink" /><div><p className="font-display text-[1.3rem] font-bold uppercase">Instagram</p><p className="mt-1 text-sm text-mute">@{settings.instagram}</p></div></a>}
            <div className="card flex items-start gap-4 p-6"><MapPin className="h-6 w-6 text-gold-ink" /><div><p className="font-display text-[1.3rem] font-bold uppercase">{c.base}</p><p className="mt-1 text-sm text-mute">{settings.address_line}. {c.baseSub}</p></div></div>
            <div className="card flex items-start gap-4 p-6"><Clock className="h-6 w-6 text-gold-ink" /><div><p className="font-display text-[1.3rem] font-bold uppercase">{c.hours}</p><p className="mt-1 text-sm text-mute">{c.hoursSub}</p></div></div>
          </div>
          <div className="card p-6 lg:col-span-7 lg:p-8"><h2 className="mb-5 text-[2rem]">{c.form}</h2>{settings.whatsapp_number ? <ContactForm whatsapp={settings.whatsapp_number} storeName={settings.store_name} /> : <p className="text-sm text-mute">{locale === "en" ? "Messages open in WhatsApp once our business number is set up." : "Pesan dapat dikirim lewat WhatsApp setelah nomor bisnis kami aktif."}</p>}</div>
        </div>
      </Band>
    </>
  );
}
