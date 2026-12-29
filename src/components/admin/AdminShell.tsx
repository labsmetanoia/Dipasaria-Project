"use client";
import Link from "@/components/Link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu as MenuIcon, X as CloseIcon } from "lucide-react";
import { Radar, LayoutDashboard, ClipboardList, ShoppingBasket, Route, Package, Users, Tag, Settings, BarChart3, LogOut, ExternalLink, Repeat, Activity, MessageCircle, ShieldCheck, Wallet, CalendarHeart, FileSignature, TrendingUp, FileCheck2, UsersRound, History, MessageSquareText, Gift, PackageSearch } from "lucide-react";
import { Logo, LogoMark } from "@/components/Logo";
import { adminLogoutAction } from "@/actions/admin";
import { ROLE_LABEL, can, sectionCap, type Role } from "@/lib/roles";

const ALL_NAV = [
  { href: "/admin", label: "Ringkasan", Icon: LayoutDashboard, exact: true },
  { href: "/admin/pesanan", label: "Pesanan", Icon: ClipboardList },
  { href: "/admin/pesanan/baca", label: "Pesanan dari WA", Icon: MessageSquareText },
  { href: "/admin/hadiah", label: "Hadiah perusahaan", Icon: Gift },
  { href: "/admin/rutin", label: "Pesanan rutin", Icon: Repeat },
  { href: "/admin/belanja-subuh", label: "Belanja subuh", Icon: ShoppingBasket },
  { href: "/admin/rute", label: "Rute dan pengemasan", Icon: Route },
  { href: "/admin/harga", label: "Harga hari ini", Icon: TrendingUp },
  { href: "/admin/produk", label: "Produk dan stok", Icon: Package },
  { href: "/admin/garansi", label: "Garansi", Icon: ShieldCheck },
  { href: "/admin/dokumen", label: "Dokumen pemasok", Icon: FileCheck2, UsersRound, History },
  { href: "/admin/whatsapp", label: "Pesan WA", Icon: MessageCircle },
  { href: "/admin/pelanggan", label: "Pelanggan", Icon: Users },
  { href: "/admin/permintaan", label: "Permintaan restoran", Icon: PackageSearch },
  { href: "/admin/piutang", label: "Piutang", Icon: Wallet },
  { href: "/admin/musim", label: "Pre-order musiman", Icon: CalendarHeart },
  { href: "/admin/penawaran", label: "Penawaran harga", Icon: FileSignature },
  { href: "/admin/promo", label: "Promo", Icon: Tag },
  { href: "/admin/intel", label: "Intelijen pasar", Icon: Radar },
  { href: "/admin/laporan", label: "Laporan", Icon: BarChart3 },
  { href: "/admin/tim", label: "Tim", Icon: UsersRound },
  { href: "/admin/aktivitas", label: "Aktivitas", Icon: History },
  { href: "/admin/pengaturan", label: "Pengaturan", Icon: Settings },
  { href: "/admin/sistem", label: "Sistem", Icon: Activity },
];
const MOBILE_PREFERRED = ["/admin", "/admin/pesanan", "/admin/belanja-subuh", "/admin/rute", "/admin/produk", "/admin/piutang", "/admin/garansi", "/admin/whatsapp"];

export function AdminShell({ children, demo, user }: { children: React.ReactNode; demo: boolean; user: { name: string; role: Role } }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]); // close the phone menu after choosing a section
  // only the sections this role may open (each page checks again on the server)
  const NAV = ALL_NAV.filter((n) => can(user.role, sectionCap(n.href)));
  const MOBILE = MOBILE_PREFERRED.filter((h) => NAV.some((n) => n.href === h)).slice(0, 5);
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href) && !ALL_NAV.some((n) => n.href !== href && n.href.startsWith(href) && pathname.startsWith(n.href)));
  return (
    <div className="flex min-h-screen bg-sand-50">
      <aside className="no-print hidden w-60 flex-none flex-col border-r border-line bg-white md:flex">
        <div className="px-5 py-5"><Logo size="sm" /><p className="mt-2 pl-[2px] font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-gold-ink">Panel pengelola</p></div>
        <nav aria-label="Menu pengelola" className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ href, label, Icon, exact }) => (
            <Link key={href} href={href} className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium ${active(href, exact) ? "bg-ocean-900 text-white" : "text-ink/70 hover:bg-sand-100"}`}><Icon className="h-4 w-4" />{label}</Link>
          ))}
        </nav>
        <div className="space-y-1 border-t border-line p-3">
          <p className="px-3 py-1 text-xs text-mute" data-signed-in>Masuk sebagai <b className="text-ink">{user.name}</b> · {ROLE_LABEL[user.role]}</p>
          <Link href="/belanja" target="_blank" className="flex items-center gap-3 px-3 py-2 text-sm text-ink/70 hover:bg-sand-100"><ExternalLink className="h-4 w-4" />Lihat toko</Link>
          <form action={adminLogoutAction}><button className="flex w-full items-center gap-3 px-3 py-2 text-sm text-ink/70 hover:bg-sand-100"><LogOut className="h-4 w-4" />Keluar</button></form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {demo && <div className="no-print bg-warn-600 px-3 py-1 text-center text-[11px] font-semibold text-white">Mode demo tanpa Supabase. Data contoh disimpan di memori dan hilang saat server dimulai ulang.</div>}
        <header className="no-print flex items-center justify-between border-b border-line bg-white px-4 py-3 md:hidden">
          <div className="flex items-center gap-2"><LogoMark className="h-7 w-7" tile /><span className="font-display text-[17px] font-extrabold uppercase tracking-[0.1em] text-ocean-950">Panel pengelola</span></div>
          {/* One button for the sections that are not in the bottom bar: a row of ~20 unlabelled icons made every page scroll sideways on a phone. */}
          <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-controls="admin-more-menu" className="flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-ocean-950 ring-1 ring-line">
            {menuOpen ? <CloseIcon className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />} Menu
          </button>
        </header>
        {menuOpen && (
          <nav id="admin-more-menu" aria-label="Menu lainnya" className="no-print border-b border-line bg-white px-2 py-2 md:hidden">
            <ul className="grid grid-cols-2 gap-1">
              {NAV.filter((n) => !MOBILE.includes(n.href)).map(({ href, label, Icon }) => (
                <li key={href}><Link href={href} onClick={() => setMenuOpen(false)} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${active(href) ? "bg-ocean-900 text-white" : "text-ink/80 hover:bg-sand-100"}`}><Icon className="h-4 w-4 shrink-0" /><span className="min-w-0">{label}</span></Link></li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between border-t border-line px-3 pt-2 text-xs text-mute">
              <span>Masuk sebagai <b className="text-ink">{user.name}</b></span>
              <form action={adminLogoutAction}><button className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-ink/70"><LogOut className="h-4 w-4" />Keluar</button></form>
            </div>
          </nav>
        )}
        <main className="flex-1 px-4 py-5 pb-[calc(6rem+var(--badge-space,0px))] md:px-8 md:py-8 md:pb-10">{children}</main>
        <nav aria-label="Menu cepat" style={{ paddingBottom: "calc(var(--safe-bottom) + 0.5rem + var(--badge-space, 0px))" }} className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur md:hidden">
          <ul className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(MOBILE.length, 1)}, minmax(0, 1fr))` }}>
            {NAV.filter((n) => MOBILE.includes(n.href)).map(({ href, label, Icon, exact }) => (
              <li key={href}><Link href={href} className={`flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium ${active(href, exact) ? "text-ocean-900" : "text-mute"}`}><Icon className="h-5 w-5" />{label}</Link></li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
