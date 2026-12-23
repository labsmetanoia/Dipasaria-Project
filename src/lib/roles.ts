// Back-office roles. The owner can do everything; staff get the parts of the panel their work needs. Every page and
// every server action names the capability it needs (requireAdmin(cap) / guard(cap)); a page or action that names
// none is owner-only, so something new is closed to staff until it is given a capability on purpose.
import type { StaffRole } from "./types";

export type Role = "owner" | StaffRole;
export type Cap =
  | "dashboard" // Ringkasan
  | "orders" // order list and detail, internal notes, status up to delivered
  | "weigh" // final weights of catch-weight lines
  | "packing" // Belanja subuh, lots and temperatures, supplier documents
  | "delivery" // route sheet, delivered / failed delivery
  | "payments" // payment status, cancelling, refunds, guarantee claims
  | "finance" // receivables, quotations, reports
  | "customers" // customers, business accounts, standing orders
  | "catalogue" // products, prices, promos, seasonal pre-orders
  | "messages"; // WhatsApp queue

const ALL: Cap[] = ["dashboard", "orders", "weigh", "packing", "delivery", "payments", "finance", "customers", "catalogue", "messages"];

export const ROLE_CAPS: Record<Role, readonly Cap[]> = {
  owner: ALL,
  finance: ["dashboard", "orders", "payments", "finance", "customers", "messages"],
  packer: ["dashboard", "orders", "weigh", "packing", "delivery"],
  driver: ["delivery"],
};

export const ROLE_LABEL: Record<Role, string> = { owner: "Pemilik", finance: "Keuangan", packer: "Pengemas", driver: "Kurir" };

export const ROLE_DESC: Record<StaffRole, string> = {
  finance: "Pembayaran, pembatalan, pengembalian dana, piutang restoran, penawaran harga, laporan, pelanggan, dan Pesan WA. Tidak dapat mengubah harga atau pengaturan.",
  packer: "Pesanan, penimbangan, Belanja subuh, lot dan suhu, dokumen pemasok, serta rute dan pengemasan. Tidak dapat melihat pembayaran, piutang, atau laporan.",
  driver: "Hanya lembar rute: alamat, kontak, serta tanda terkirim atau gagal antar.",
};

/** null cap = owner only. */
export function can(role: Role, cap: Cap | null | undefined): boolean {
  if (role === "owner") return true;
  return cap ? ROLE_CAPS[role].includes(cap) : false;
}

/** Where a role lands after signing in, and where it is sent from a page it may not open. */
export function homeFor(role: Role): string {
  return role === "driver" ? "/admin/rute" : "/admin";
}

/** Capability per back-office section (longest prefix wins), for the menu. Pages check their own cap as well. */
export const SECTION_CAP: Array<[string, Cap | null]> = [
  ["/admin/pesanan/baca", "customers"],
  ["/admin/pesanan", "orders"],
  ["/admin/rutin", "customers"],
  ["/admin/pelanggan", "customers"],
  ["/admin/belanja-subuh", "packing"],
  ["/admin/dokumen", "packing"],
  ["/admin/rute", "delivery"],
  ["/admin/harga", "catalogue"],
  ["/admin/produk", "catalogue"],
  ["/admin/musim", "catalogue"],
  ["/admin/promo", "catalogue"],
  ["/admin/garansi", "payments"],
  ["/admin/hadiah", "customers"],
  ["/admin/whatsapp", "messages"],
  ["/admin/piutang", "finance"],
  ["/admin/penawaran", "finance"],
  ["/admin/permintaan", "customers"],
  ["/admin/laporan", "finance"],
  ["/admin/intel", null],
  ["/admin/pengaturan", null],
  ["/admin/sistem", null],
  ["/admin/tim", null],
  ["/admin/aktivitas", null],
  ["/admin", "dashboard"],
];

export function sectionCap(path: string): Cap | null {
  const hit = SECTION_CAP.find(([p]) => path === p || path.startsWith(`${p}/`));
  return hit ? hit[1] : null;
}

/** Validation of a team member from Tim. */
export function staffError(s: { name: string; phone: string; role: string }): string | null {
  if (s.name.trim().length < 2 || s.name.trim().length > 60) return "Nama harus 2–60 karakter.";
  if (!/^62\d{8,13}$/.test(s.phone)) return "Nomor WhatsApp tidak valid.";
  if (!["finance", "packer", "driver"].includes(s.role)) return "Peran tidak dikenal.";
  return null;
}

/** Human labels for the activity log. */
export const ACTIVITY_LABEL: Record<string, string> = {
  "order.status": "Status pesanan",
  "order.cancel": "Pembatalan pesanan",
  "order.weigh": "Penimbangan",
  "order.payment": "Status pembayaran",
  "order.pay_by": "Batas bayar",
  "order.refund": "Pengembalian dana",
  "order.lot": "Lot baris pesanan",
  "order.temps": "Suhu pesanan",
  "order.delivered": "Terkirim",
  "order.failed": "Gagal antar",
  "claim.resolve": "Keputusan laporan garansi",
  "variant.update": "Harga atau ukuran",
  "variant.create": "Ukuran baru",
  "product.save": "Produk",
  "product.availability": "Ketersediaan produk",
  "prices.daily": "Harga hari ini",
  "prices.band_break": "Harga mingguan diubah sebelum Minggu",
  "spec.save": "Kartu spesifikasi restoran",
  "spec.delete": "Kartu spesifikasi dihapus",
  "sourcing.answer": "Jawaban permintaan restoran",
  "promo.save": "Promo",
  "promo.delete": "Hapus promo",
  "campaign.save": "Pre-order musiman",
  "settings.update": "Pengaturan",
  "area.save": "Wilayah pengiriman",
  "slot.save": "Jam pengiriman",
  "account.approve": "Persetujuan akun bisnis",
  "account.reject": "Pendaftaran bisnis ditolak",
  "intel.run": "Pengumpulan data intelijen",
  "intel.links": "Sumber data produk",
  "intel.auction": "Catatan harga lelang",
  "intel.auction_delete": "Hapus catatan harga lelang",
  "intel.supplier_add": "Pemasok ditambahkan ke direktori",
  "intel.supplier_update": "Data pemasok",
  "intel.supplier_delete": "Pemasok dihapus dari direktori",
  "intel.reference": "Harga acuan",
  "intel.reference_delete": "Harga acuan dihapus",
  "intel.alert": "Peringatan harga dibuat",
  "intel.alert_delete": "Peringatan harga dihapus",
  "account.update": "Akun bisnis",
  "account.code": "Kode akses akun bisnis",
  "account.credit": "Batas kredit dan tempo",
  "account.payment": "Pembayaran restoran",
  "account.payment_delete": "Hapus pembayaran restoran",
  "contract.add": "Harga kontrak",
  "contract.delete": "Hapus harga kontrak",
  "quote.save": "Penawaran",
  "quote.status": "Status penawaran",
  "purchase.add": "Belanja subuh",
  "purchase.delete": "Hapus belanja subuh",
  "document.add": "Dokumen pemasok",
  "document.delete": "Hapus dokumen pemasok",
  "staff.save": "Anggota tim",
  "order.read": "Pesan WA dibaca",
  "order.from_wa": "Pesanan dari WhatsApp",
  "gift.batch": "Kiriman hadiah perusahaan",
  "gift.paid": "Kiriman hadiah lunas",
};
