import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "crypto";
import { getRepo, isSupabaseConfigured } from "./data";
import type { BusinessAccount, StaffMember } from "./types";
import { can, homeFor, type Cap, type Role } from "./roles";

export const BIZ_COOKIE = "dp_biz";
export const ADMIN_COOKIE = "dp_admin";
export const STAFF_COOKIE = "dp_staff";
const NINETY_DAYS = 90 * 24 * 3600;

const KNOWN_DEFAULTS = new Set(["", "dev-secret-change-me", "change-me-to-a-long-random-string"]);

export function secret(): string {
  const s = process.env.SESSION_SECRET ?? "";
  if (KNOWN_DEFAULTS.has(s) || s.length < 16) {
    // In production a missing or published secret would let anyone forge sessions: refuse to run.
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET belum diset atau masih nilai contoh. Gunakan string acak minimal 32 karakter.");
    return "dev-secret-change-me";
  }
  return s;
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

// ---------- Business account session (phone + access code) ----------

/** The signed-in business account, without secrets (access code, internal notes), so it is safe to pass to client components. */
export async function getCurrentAccount(): Promise<BusinessAccount | null> {
  const token = (await cookies()).get(BIZ_COOKIE)?.value;
  if (!token) return null;
  const repo = await getRepo();
  const account = await repo.getAccountBySession(token);
  return account ? { ...account, access_code: null, notes: "" } : null;
}

/** Who is signed in to the back-office: the owner (email login) or a team member (WhatsApp code). */
export interface Principal { id: string; name: string; role: Role }

/**
 * Use at the top of every back-office page (layouts alone do not protect pages in the App Router), with the capability
 * the page needs. Without a capability the page is owner-only. Signed out: to the login; without the capability: to
 * the member's own start page.
 */
export async function requireAdmin(cap?: Cap): Promise<Principal> {
  const p = await getPrincipal();
  const { redirect } = await import("next/navigation");
  if (!p) return redirect("/admin/login");
  if (!can(p.role, cap ?? null)) return redirect(homeFor(p.role));
  return p;
}

const ADMIN_TTL = 12 * 3600; // demo-mode admin session lifetime, seconds

function demoAdminPassword(): string | null {
  const p = process.env.DEMO_ADMIN_PASSWORD;
  if (p) return p;
  return process.env.NODE_ENV === "production" ? null : "dipasaria";
}

export async function setBusinessSession(token: string) {
  (await cookies()).set(BIZ_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: NINETY_DAYS });
}

export async function clearBusinessSession() {
  const jar = await cookies();
  const token = jar.get(BIZ_COOKIE)?.value;
  if (token) await (await getRepo()).endSession(token).catch(() => undefined); // finish before responding (serverless may stop right after)
  jar.delete(BIZ_COOKIE);
}

// ---------- Admin session ----------
// Supabase mode: Supabase Auth (email + password) and membership of the admins table.
// Demo mode: a single password from DEMO_ADMIN_PASSWORD, signed into a cookie.

/** Any back-office user (owner or team member) is signed in. Capabilities are checked by requireAdmin and guard. */
export async function isAdmin(): Promise<boolean> {
  return Boolean(await getPrincipal());
}

/** Memoised per request (the layout, the page and its parts all ask). */
export const getPrincipal = cache(async (): Promise<Principal | null> => {
  const owner = await ownerSession();
  if (owner) return owner;
  const m = await getStaffMember();
  return m ? { id: m.id, name: m.name, role: m.role } : null;
});

async function ownerSession(): Promise<Principal | null> {
  const jar = await cookies();
  if (isSupabaseConfigured()) {
    const { createServerClient } = await import("@supabase/ssr");
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookies: { getAll: () => jar.getAll(), setAll: () => undefined },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    const { createClient } = await import("@supabase/supabase-js");
    const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const { data: row } = await service.from("admins").select("user_id, label").eq("user_id", data.user.id).maybeSingle();
    return row ? { id: `owner:${data.user.id}`, name: String((row as { label?: string }).label || data.user.email || "Pemilik"), role: "owner" } : null;
  }
  const v = jar.get(ADMIN_COOKIE)?.value;
  if (!v) return null;
  const [exp, mac] = v.split(".");
  if (!exp || !mac || Number(exp) < Date.now() / 1000) return null;
  const expected = sign(`admin:${exp}`);
  return mac.length === expected.length && timingSafeEqual(Buffer.from(mac), Buffer.from(expected)) ? { id: "owner:demo", name: "Pemilik", role: "owner" } : null;
}

export async function adminLogin(email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const jar = await cookies();
  if (isSupabaseConfigured()) {
    const { createServerClient } = await import("@supabase/ssr");
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (list) => list.forEach(({ name, value, options }) => jar.set(name, value, options)),
      },
    });
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: "Email atau kata sandi salah." };
    if (!(await ownerSession())) {
      await supabase.auth.signOut();
      return { ok: false, error: "Akun ini belum terdaftar sebagai admin." };
    }
    return { ok: true };
  }
  const expected = demoAdminPassword();
  if (!expected) return { ok: false, error: "Login admin mode demo dinonaktifkan: set DEMO_ADMIN_PASSWORD." };
  const a = Buffer.from(password), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, error: "Kata sandi salah." };
  const exp = Math.floor(Date.now() / 1000) + ADMIN_TTL;
  jar.set(ADMIN_COOKIE, `${exp}.${sign(`admin:${exp}`)}`, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: ADMIN_TTL });
  return { ok: true };
}

export async function adminLogout() {
  const jar = await cookies();
  if (isSupabaseConfigured()) {
    const { createServerClient } = await import("@supabase/ssr");
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (list) => list.forEach(({ name, value, options }) => jar.set(name, value, options)),
      },
    });
    await supabase.auth.signOut();
  }
  jar.delete(ADMIN_COOKIE);
  await clearStaffSession();
}

// ---------- Team member session ----------
// A one-time code on the member's WhatsApp number (the same channel as household logins, with its own hash prefix and
// tables, so a household code never opens the back-office). 12-hour sessions; the database only sees hashes.
const STAFF_TTL = 12 * 3600;
export const staffCodeHash = (phone: string, code: string) => createHmac("sha256", secret()).update(`staff:${phone}:${code}`).digest("hex");
const staffTokenHash = (token: string) => createHash("sha256").update(`staff:${token}`).digest("hex");
export const newStaffCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

export async function getStaffMember(): Promise<StaffMember | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  return (await getRepo()).getStaffBySession(staffTokenHash(token));
}

/** Checks the code; on success the session cookie is set. */
export async function staffSignIn(phone: string, code: string): Promise<{ ok: true; role: Role } | { ok: false; error: string }> {
  const repo = await getRepo();
  const token = randomBytes(32).toString("base64url");
  const r = await repo.staffLogin(phone, staffCodeHash(phone, code), staffTokenHash(token));
  if (r.status !== "ok") return { ok: false, error: r.status === "locked" ? "Terlalu banyak kode salah. Minta kode baru." : r.status === "expired" ? "Kode kedaluwarsa. Minta kode baru." : "Kode salah." };
  (await cookies()).set(STAFF_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: STAFF_TTL });
  const m = await repo.getStaffBySession(staffTokenHash(token));
  return { ok: true, role: m?.role ?? "driver" };
}

export async function clearStaffSession() {
  const jar = await cookies();
  const token = jar.get(STAFF_COOKIE)?.value;
  if (token) await (await getRepo()).endStaffSession(staffTokenHash(token)).catch(() => undefined);
  jar.delete(STAFF_COOKIE);
}
