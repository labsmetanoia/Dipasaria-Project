import Link from "@/components/Link";
import { Instagram, MessageCircle, Send } from "lucide-react";
import { Logo, Tagline } from "@/components/Logo";
import { Sisik } from "@/components/site/Decor";
import { waLink } from "@/lib/format";
import { fmt, type Dict } from "@/lib/i18n/dict";
import type { Locale } from "@/lib/i18n";
import type { Settings } from "@/lib/types";

export function Footer({ settings, t, locale }: { settings: Settings; t: Dict; locale: Locale }) {
 const en = locale === "en";
 const col = "space-y-2.5 font-sans text-[13.5px] text-white/75";
 const link = "block hover:text-coral-500";
 return (
    <footer className="border-t-4 border-coral-500 bg-ocean-950 text-white">
      <div className="container-x grid gap-10 py-14 md:grid-cols-12">
        <div className="md:col-span-4">
          <Logo dark size="lg" tagline />
          <p className="mt-5 max-w-xs font-sans text-[13.5px] leading-relaxed text-white/70">{en ? "A principal trader on the Muara Baru auction floor at 3 a.m. Named, size-graded seafood and halal chicken for Jakarta's restaurants and homes, delivered cold the next morning." : "Kami membeli sendiri ikan di lantai lelang Muara Baru sejak pukul 03.00. Kami memasok seafood yang jelas jenis dan ukurannya, serta ayam halal, untuk restoran dan rumah tangga di Jakarta dan Tangerang. Pesanan diantar dingin keesokan paginya."}</p>
          <div className="mt-5 flex gap-2">
            {settings.whatsapp_number && <a href={waLink(settings.whatsapp_number, fmt(t.common.chatDefault, { store: settings.store_name }))} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="flex h-9 w-9 items-center justify-center border border-white/20 hover:border-coral-500 hover:text-coral-500"><MessageCircle className="h-4 w-4" /></a>}
            {settings.instagram && <a href={`https://instagram.com/${settings.instagram}`} target="_blank" rel="noreferrer" aria-label="Instagram" className="flex h-9 w-9 items-center justify-center border border-white/20 hover:border-coral-500 hover:text-coral-500"><Instagram className="h-4 w-4" /></a>}
          </div>
        </div>
        <div className="md:col-span-2">
          <h2 className="mb-4 font-sans text-[11px] font-bold uppercase tracking-[0.22em] text-coral-500">{en ? "Support" : "Bantuan"}</h2>
          <div className={col}>
            <Link className={link} href="/rumah-tangga">{en ? "How it works & FAQ" : "Cara kerja dan tanya jawab"}</Link>
            <Link className={link} href="/kontak">{t.nav.contact}</Link>
            <Link className={link} href="/pesanan">{t.nav.track}</Link>
            <Link className={link} href="/tentang#standar">{en ? "Halal & standards" : "Halal dan standar mutu"}</Link>
            <Link className={link} href="/privasi">{t.footer.privacy}</Link>
          </div>
        </div>
        <div className="md:col-span-2">
          <h2 className="mb-4 font-sans text-[11px] font-bold uppercase tracking-[0.22em] text-coral-500">{t.nav.about}</h2>
          <div className={col}>
            <Link className={link} href="/tentang">{t.nav.aboutStory}</Link>
            <Link className={link} href="/tentang#makna-logo">{en ? "The meaning of our mark" : "Makna logo"}</Link>
            <Link className={link} href="/restoran">{t.nav.forRestaurants}</Link>
            <Link className={link} href="/resep">{t.nav.recipes}</Link>
            <Link className={link} href="/panduan">{t.nav.guides}</Link>
            <Link className={link} href="/akun">{t.nav.businessAccount}</Link>
            <Link className={link} href="/restoran#daftar">{t.account.register}</Link>
          </div>
        </div>
        <div className="md:col-span-4">
{settings.whatsapp_number && (<>
          <h2 className="mb-2 font-sans text-[11px] font-bold uppercase tracking-[0.22em] text-coral-500">{en ? "Daily catch on WhatsApp" : "Kabar ikan segar harian"}</h2>
          <p className="font-sans text-[12.5px] text-white/60">{en ? "Get the morning's species, grades and prices before the 20:00 cut-off." : "Terima daftar jenis, ukuran, dan harga ikan hari ini sebelum batas pesan pukul 20.00 WIB."}</p>
          <form action={waLink(settings.whatsapp_number, en ? `Hello ${settings.store_name}, please add me to the daily catch broadcast.` : `Halo ${settings.store_name}, mohon daftarkan saya untuk menerima kabar ikan segar harian.`)} method="get" target="_blank" className="mt-4 flex border-b border-white/30">
            <input className="w-full bg-transparent py-2 font-sans text-[13px] uppercase tracking-wider text-white placeholder:text-white/60 focus:outline-none" placeholder={en ? "Your WhatsApp number" : "Nomor WhatsApp Anda"} />
            <button className="px-2 text-white/70 hover:text-coral-500" aria-label={en ? "Subscribe" : "Daftar"}><Send className="h-4 w-4" /></button>
          </form>
          </>)}
          <p className="mt-6 font-sans text-[12px] text-white/65">{settings.address_line}{settings.whatsapp_number ? ` · +${settings.whatsapp_number} · 08.00–21.00 WIB` : ""}</p>
        </div>
      </div>
      <div className="relative overflow-hidden border-t border-white/10">
        <Sisik opacity={0.1} />
        <div className="container-x relative flex items-center justify-between gap-6 py-10">
          <div><Tagline dark /><p className="mt-3 max-w-md font-display text-[1.8rem] font-bold uppercase leading-none text-white sm:text-[2.2rem]">{en ? "Fresh from the dawn auction, ready for your kitchen." : "Segar dari lelang subuh, siap untuk dapur Anda."}</p></div>
          {/* a file, not inline SVG: 14 KB that the browser caches instead of downloading with every page */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/seal.svg" alt="Dipasaria · Segar & terpilih · Muara Baru, Jakarta" width={128} height={128} loading="lazy" decoding="async" className="h-24 w-24 flex-none sm:h-32 sm:w-32" />
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col gap-1 py-4 font-sans text-[11px] uppercase tracking-[0.12em] text-white/65 sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} {settings.legal_name || "Dipasaria"}. {t.footer.rights} {en ? "Seafood-led protein supplier, Jakarta." : "Seafood lelang subuh, ayam halal, dan telur untuk dapur Jakarta."}</p>
          <p>{t.footer.note}</p>
        </div>
        {/* seller identity and the rules of sale: who sells, and on what terms (Indonesian e-commerce rules expect both) */}
        <div className="container-x flex flex-col gap-2 border-t border-white/10 py-4 font-sans text-[11.5px] text-white/60 sm:flex-row sm:items-center sm:justify-between" data-seller-identity>
          <p>{[settings.legal_name, settings.nib ? `NIB ${settings.nib}` : null, settings.npwp ? `NPWP ${settings.npwp}` : null, settings.legal_address || settings.address_line].filter(Boolean).join(" · ")}</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <Link className="hover:text-coral-500" href="/syarat-ketentuan">{en ? "Terms of sale" : "Syarat & ketentuan"}</Link>
            <Link className="hover:text-coral-500" href="/garansi-pengembalian">{en ? "Guarantee & returns" : "Garansi & pengembalian"}</Link>
            <Link className="hover:text-coral-500" href="/privasi">{t.footer.privacy}</Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
