// Intelijen pasar (owner only): outside prices next to Dipasaria's own costs and sales, turned into signals.
import { requireAdmin } from "@/lib/auth";
import { IntelTabs } from "@/components/admin/intel/IntelTabs";

export default async function IntelLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Intelijen pasar</p>
        <h1 className="text-2xl text-ocean-900">Harga pasar dan sinyal</h1>
        <p className="max-w-3xl text-sm text-mute">Harga pendaratan, produsen, pedagang besar, dan konsumen dari sumber resmi, berdampingan dengan biaya dan penjualan Dipasaria. Setiap angka menyebut sumber, tanggal, dan jenisnya. Angka basi tidak dipakai untuk sinyal.</p>
      </div>
      <IntelTabs />
      {children}
    </div>
  );
}
