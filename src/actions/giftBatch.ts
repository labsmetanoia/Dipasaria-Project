"use server";
// Corporate gift batches: preview and place, from the company's own account or by the shop on its behalf.
import { revalidatePath } from "next/cache";
import { getRepo } from "@/lib/data";
import { getCurrentAccount, getPrincipal } from "@/lib/auth";
import { can } from "@/lib/roles";
import { logActivity } from "@/lib/activity";
import { allow, clientIp, TOO_MANY } from "@/lib/guard";
import { batchOrders, planGiftBatch, type GiftBatchInput, type GiftBatchPlan } from "@/lib/giftBatchServer";
import type { BusinessAccount } from "@/lib/types";

type R<T> = { ok: true; data: T } | { ok: false; error: string };

/** The company: its own signed-in account; the shop (owner or finance): any approved account. */
async function whoFor(accountId?: string | null): Promise<{ account: BusinessAccount; by: string; staff: Awaited<ReturnType<typeof getPrincipal>> } | null> {
  const repo = await getRepo();
  if (accountId) {
    const me = await getPrincipal();
    if (!me || !can(me.role, "customers")) throw new Error("Tidak berwenang.");
    const a = await repo.getAccount(String(accountId));
    return a && a.status === "approved" ? { account: a, by: `${me.name} (Dipasaria)`, staff: me } : null;
  }
  const session = await getCurrentAccount();
  if (!session || session.status !== "approved") return null;
  const a = await repo.getAccount(session.id); // the stored account (limits, terms), not the session copy
  return a ? { account: a, by: a.contact_name || a.business_name, staff: null } : null;
}

const clean = (i: GiftBatchInput): GiftBatchInput => ({
  sheet: String(i?.sheet ?? ""), variant_id: String(i?.variant_id ?? ""), prep_option_id: i?.prep_option_id ? String(i.prep_option_id) : null,
  qty: Number(i?.qty) || 1, sender_name: String(i?.sender_name ?? ""), card_default: String(i?.card_default ?? ""),
  payment_method: i?.payment_method === "terms" ? "terms" : "transfer", per_day: Number(i?.per_day) || 40,
  from_day: /^\d{4}-\d{2}-\d{2}$/.test(String(i?.from_day ?? "")) ? String(i.from_day) : null, client_ref: String(i?.client_ref ?? ""),
});

export async function previewGiftBatchAction(input: GiftBatchInput, accountId?: string | null): Promise<R<GiftBatchPlan>> {
  const who = await whoFor(accountId);
  if (!who) return { ok: false, error: "Masuk dengan akun bisnis yang sudah disetujui." };
  if (!accountId && !(await allow("lookup", await clientIp()))) return { ok: false, error: TOO_MANY };
  return { ok: true, data: await planGiftBatch(await getRepo(), who.account, clean(input)) };
}

export async function placeGiftBatchAction(input: GiftBatchInput, accountId?: string | null): Promise<R<{ id: string; code: string; plan: GiftBatchPlan }>> {
  const who = await whoFor(accountId);
  if (!who) return { ok: false, error: "Masuk dengan akun bisnis yang sudah disetujui." };
  const i = clean(input);
  if (!/^gb:[A-Za-z0-9-]{8,60}$/.test(i.client_ref)) return { ok: false, error: "Muat ulang halaman dan coba lagi." };
  const repo = await getRepo();
  const plan = await planGiftBatch(repo, who.account, i);
  const bad = plan.recipients.filter((r) => r.errors.length);
  if (plan.errors.length) return { ok: false, error: plan.errors[0] };
  if (bad.length) return { ok: false, error: `Data ${bad.length} penerima belum benar (baris ${bad.slice(0, 5).map((r) => r.row).join(", ")}${bad.length > 5 ? ", …" : ""}). Perbaiki daftar, lalu periksa lagi.` };
  const productId = (await repo.getProducts()).find((p) => p.variants.some((v) => v.id === i.variant_id))!.id;
  const r = await repo.placeGiftBatch(
    { account_id: who.account.id, sender_name: i.sender_name.trim(), variant_id: i.variant_id, prep_option_id: i.prep_option_id, payment_method: i.payment_method, client_ref: i.client_ref, created_by: who.by },
    batchOrders(who.account, i, plan, productId),
  );
  if (!r.ok) return r;
  if (who.staff) await logActivity(who.staff, "gift.batch", r.data.code, { account: who.account.business_name, recipients: r.data.recipients, total: r.data.total_est });
  revalidatePath("/akun/hadiah");
  revalidatePath("/admin", "layout");
  return { ok: true, data: { id: r.data.id, code: r.data.code, plan } };
}

/** A transfer batch paid in one transfer: every order in it is marked paid at once. */
export async function markGiftBatchPaidAction(id: string): Promise<R<number>> {
  const me = await getPrincipal();
  if (!me || !can(me.role, "payments")) throw new Error("Tidak berwenang.");
  const repo = await getRepo();
  const got = await repo.getGiftBatch(String(id));
  if (!got) return { ok: false, error: "Kiriman hadiah tidak ditemukan." };
  if (got.batch.payment_method !== "transfer") return { ok: false, error: "Kiriman tempo dibayar lewat tagihan piutang restoran." };
  let n = 0;
  for (const o of got.orders) {
    if (o.status === "cancelled" || o.payment_status === "paid") continue;
    const r = await repo.setPaymentStatus(o.id, "paid");
    if (r.ok) n++;
  }
  await repo.setGiftBatchPaid(got.batch.id, true);
  await logActivity(me, "gift.paid", got.batch.code, { orders: n, total: got.batch.total_est });
  revalidatePath("/admin", "layout");
  return { ok: true, data: n };
}
