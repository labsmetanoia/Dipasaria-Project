"use server";
// Restaurant services: spec cards (kept by the back-office) and the chef's sourcing desk (asked by the restaurant,
// answered by the back-office).
import { revalidatePath } from "next/cache";
import { getRepo } from "@/lib/data";
import { getCurrentAccount, getPrincipal, type Principal } from "@/lib/auth";
import { can, type Cap } from "@/lib/roles";
import { logActivity } from "@/lib/activity";
import { alert } from "@/lib/monitor";
import { nowJakarta } from "@/lib/format";
import { cleanSpec, specError } from "@/lib/specs";
import { answerError, cleanSourcing, sourcingError, type SourcingInput } from "@/lib/sourcing";
import type { AccountSpec, SourcingRequest, SourcingStatus } from "@/lib/types";

type R<T> = { ok: true; data: T } | { ok: false; error: string };

async function guard(cap: Cap): Promise<Principal> {
  const p = await getPrincipal();
  if (!p || !can(p.role, cap)) throw new Error("Tidak berwenang.");
  return p;
}

// ---- spec cards (back-office) ----

export async function saveAccountSpecAction(raw: Record<string, unknown>): Promise<R<AccountSpec>> {
  const me = await guard("customers");
  const input = cleanSpec(raw);
  const repo = await getRepo();
  const [account, products] = await Promise.all([repo.getAccount(input.account_id), repo.getProducts({ includeInactive: true })]);
  if (!account) return { ok: false, error: "Restoran tidak ditemukan." };
  const product = products.find((p) => p.variants.some((v) => v.id === input.variant_id));
  const e = specError(input, product);
  if (e) return { ok: false, error: e };
  const r = await repo.saveAccountSpec(input);
  if (!r.ok) return r;
  await logActivity(me, "spec.save", account.business_name, { size: `${product!.name} ${product!.variants.find((v) => v.id === input.variant_id)!.label}`, spec: input });
  revalidatePath(`/admin/pelanggan/spek/${account.id}`);
  revalidatePath("/akun");
  return r;
}

export async function deleteAccountSpecAction(id: string, accountId: string): Promise<R<null>> {
  const me = await guard("customers");
  const repo = await getRepo();
  const spec = (await repo.listAccountSpecs(String(accountId))).find((s) => s.id === id);
  if (!spec) return { ok: false, error: "Kartu spesifikasi tidak ditemukan." };
  await repo.deleteAccountSpec(spec.id);
  await logActivity(me, "spec.delete", spec.account_id, { variant_id: spec.variant_id });
  revalidatePath(`/admin/pelanggan/spek/${spec.account_id}`);
  revalidatePath("/akun");
  return { ok: true, data: null };
}

// ---- chef's sourcing desk ----

/** A signed-in restaurant asks for something outside the range; the owner gets an alert. Ten requests a day at most. */
export async function requestSourcingAction(raw: Partial<Record<keyof SourcingInput, unknown>>): Promise<R<SourcingRequest>> {
  const account = await getCurrentAccount();
  if (!account || account.status !== "approved") return { ok: false, error: "Masuk dengan akun bisnis untuk meminta dicarikan produk." };
  const input = cleanSourcing(raw);
  const e = sourcingError(input, nowJakarta().date);
  if (e) return { ok: false, error: e };
  const repo = await getRepo();
  if (!(await repo.hitRateLimit(`sourcing:${account.id}`, 86400, 10))) return { ok: false, error: "Sudah 10 permintaan hari ini. Hubungi kami melalui WhatsApp untuk permintaan lain." };
  const r = await repo.createSourcingRequest({ account_id: account.id, ...input });
  if (!r.ok) return r;
  await alert(`Permintaan dicarikan dari ${account.business_name}: ${input.item}${input.qty ? `, ${input.qty}` : ""}${input.needed_by ? `, untuk ${input.needed_by}` : ""}. Jawab di Permintaan restoran.`);
  revalidatePath("/akun");
  revalidatePath("/admin/permintaan");
  return r;
}

export async function answerSourcingAction(id: string, status: SourcingStatus, reply: string): Promise<R<SourcingRequest>> {
  const me = await guard("customers");
  const text = String(reply ?? "").trim();
  const e = answerError(String(status), text);
  if (e) return { ok: false, error: e };
  const repo = await getRepo();
  const r = await repo.answerSourcingRequest(String(id), status, text);
  if (!r.ok) return r;
  await logActivity(me, "sourcing.answer", r.data.item, { status, reply: text });
  revalidatePath("/admin/permintaan");
  revalidatePath("/akun");
  return r;
}
