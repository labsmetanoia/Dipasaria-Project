// What the gift-batch pages show: gift choices and the delivery report rows. Server only (reads the catalogue).
import "server-only";
import type { Repo } from "./data/repo";
import type { Order } from "./types";
import { giftProducts } from "./giftBatchServer";
import { rupiah } from "./format";
import type { GiftOption } from "@/components/GiftBatchForm";

export async function giftOptions(repo: Repo): Promise<GiftOption[]> {
  const [products, campaigns, settings] = await Promise.all([repo.getProducts(), repo.getCampaigns({ includeInactive: true }), repo.getSettings()]);
  // seasonal gift boxes first, then the value boxes, then everything else a company might send
  const rank = (p: { campaign_id?: string | null; category_id: string }) => (p.campaign_id ? 0 : p.category_id === "c_paket" ? 1 : 2);
  return giftProducts(products, campaigns, settings.cutoff_time)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => ({
      variant_id: v.id,
      label: `${p.name} · ${v.label} · ${rupiah(v.price_business)}`,
      min_qty: v.min_qty,
      prep: p.prep_options.map((o) => ({ id: o.id, label: o.label })),
      seasonal: p.campaign_id ? campaigns.find((c) => c.id === p.campaign_id)?.name ?? null : null,
    })));
}

export const DELIVERY_STATE: Record<string, string> = { new: "Diterima", confirmed: "Dikonfirmasi", packing: "Dikemas", delivering: "Dalam perjalanan", completed: "Sampai", cancelled: "Dibatalkan" };

/** The delivery report as CSV rows (also shown as a table). */
export function reportRows(orders: Order[]): string[][] {
  const rows = [["no", "kode pesanan", "penerima", "telepon penerima", "alamat", "wilayah", "tanggal kirim", "jam", "status", "diterima pada", "diterima oleh", "kartu", "total"]];
  orders.forEach((o, i) => rows.push([
    String(i + 1), o.code, o.customer_name, o.recipient_phone ? `+${o.recipient_phone}` : "", o.address, o.area_name, o.delivery_date, o.slot_label,
    DELIVERY_STATE[o.status] ?? o.status, o.delivered_at ? new Date(o.delivered_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "", o.delivery_note ?? "",
    o.gift_message ?? "", String(o.total_final ?? o.total_est),
  ]));
  return rows;
}

export const toCsv = (rows: string[][]) => rows.map((r) => r.map((c) => (/[",;\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(";")).join("\r\n");
