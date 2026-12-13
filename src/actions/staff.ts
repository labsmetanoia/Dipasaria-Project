"use server";
// Team sign-in (WhatsApp code) and the owner's team management.
import { revalidatePath } from "next/cache";
import { getRepo } from "@/lib/data";
import { isValidPhone, normalizePhone } from "@/lib/format";
import { allow, clientIp, TOO_MANY } from "@/lib/guard";
import { reportError } from "@/lib/monitor";
import { sendAuthCode } from "@/lib/notify/cloud";
import { otpChannel } from "@/lib/customer";
import { getPrincipal, newStaffCode, staffCodeHash, staffSignIn } from "@/lib/auth";
import { homeFor, staffError } from "@/lib/roles";
import { logActivity } from "@/lib/activity";
import type { StaffMember, StaffRole } from "@/lib/types";

type R<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Sends a code when the number belongs to an active team member. The answer is the same either way, so the form does
 * not tell a stranger who is on the team. Demo mode shows the code on screen (only when one was made).
 */
export async function requestStaffCodeAction(phone: string): Promise<R<{ phone: string; demoCode?: string }>> {
  if (typeof phone !== "string" || !isValidPhone(phone)) return { ok: false, error: "Nomor WhatsApp tidak valid." };
  const channel = otpChannel();
  if (!channel) return { ok: false, error: "Tim belum dapat masuk dengan WhatsApp karena WhatsApp Cloud API belum diatur. Pemilik tetap masuk dengan email." };
  const ip = await clientIp();
  const p = normalizePhone(phone);
  if (!(await allow("otpIp", `staff:${ip}`)) || !(await allow("otpPhone", `staff:${p}`))) return { ok: false, error: TOO_MANY };
  const code = newStaffCode();
  const r = await (await getRepo()).staffRequestCode(p, staffCodeHash(p, code));
  if (!r.ok) return { ok: false, error: r.error };
  if (!r.data) return { ok: true, data: { phone: p } };
  if (channel === "demo") return { ok: true, data: { phone: p, demoCode: code } };
  const sent = await sendAuthCode(p, code);
  if (!sent.ok) {
    await reportError("action", `Kode masuk tim gagal dikirim: ${sent.error}`, { path: "/admin/login (tim)" });
    return { ok: false, error: "Kode belum dapat dikirim ke WhatsApp. Coba lagi dalam beberapa menit." };
  }
  return { ok: true, data: { phone: p } };
}

export async function verifyStaffCodeAction(phone: string, code: string): Promise<R<{ home: string }>> {
  if (typeof phone !== "string" || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return { ok: false, error: "Masukkan 6 angka kode dari WhatsApp." };
  if (!(await allow("otpVerify", `staff:${await clientIp()}`))) return { ok: false, error: TOO_MANY };
  const p = normalizePhone(phone);
  const r = await staffSignIn(p, code.trim());
  if (!r.ok) return r;
  return { ok: true, data: { home: homeFor(r.role) } };
}

export async function saveStaffAction(input: { id?: string; name: string; phone: string; role: StaffRole; active: boolean }): Promise<R<StaffMember>> {
  const me = await getPrincipal();
  if (!me || me.role !== "owner") throw new Error("Tidak berwenang.");
  const s = { id: typeof input.id === "string" && input.id ? input.id : undefined, name: String(input.name ?? "").trim(), phone: normalizePhone(String(input.phone ?? "")), role: input.role, active: input.active !== false };
  const err = staffError(s);
  if (err) return { ok: false, error: err };
  const repo = await getRepo();
  const before = s.id ? (await repo.listStaff()).find((x) => x.id === s.id) : undefined;
  const r = await repo.saveStaff(s);
  if (r.ok) {
    await logActivity(me, "staff.save", r.data.name, before ? { role: [before.role, r.data.role], active: [before.active, r.data.active], phone: before.phone !== r.data.phone ? [before.phone, r.data.phone] : undefined } : { created: true, role: r.data.role });
    revalidatePath("/admin/tim");
  }
  return r;
}
