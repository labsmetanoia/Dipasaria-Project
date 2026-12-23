"use client";
import Link from "@/components/Link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/admin/intel", label: "Sinyal" },
  { href: "/admin/intel/harga", label: "Harga" },
  { href: "/admin/intel/musim", label: "Musim" },
  { href: "/admin/intel/peta", label: "Peta" },
  { href: "/admin/intel/pemasok", label: "Pemasok" },
  { href: "/admin/intel/proyeksi", label: "Proyeksi" },
  { href: "/admin/intel/peringatan", label: "Peringatan" },
  { href: "/admin/intel/ekonomi", label: "Ekonomi" },
  { href: "/admin/intel/data", label: "Data" },
  { href: "/admin/intel/sumber", label: "Sumber data" },
];

export function IntelTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Bagian intelijen pasar" className="no-print flex flex-wrap gap-1 border-b border-line">
      {TABS.map((t) => {
        const on = t.href === "/admin/intel" ? path === t.href : path.startsWith(t.href);
        return <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${on ? "border-ocean-900 text-ocean-900" : "border-transparent text-ink/60 hover:text-ink"}`}>{t.label}</Link>;
      })}
    </nav>
  );
}
