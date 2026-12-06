"use client";
import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { adminLoginAction } from "@/actions/admin";
import { Logo } from "@/components/Logo";
import { Sisik } from "@/components/site/Decor";
import { Field } from "@/components/ui";
import { StaffLogin } from "@/components/admin/StaffLogin";

/** Owner sign-in (email and password) and team sign-in (WhatsApp code). `demo`: the site runs without a database. */
export function AdminLoginForm({ demo }: { demo: boolean }) {
  const [state, action, pending] = useActionState(adminLoginAction, undefined);
  const [tab, setTab] = useState<"owner" | "staff">("owner");
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ocean-950 px-4">
      <Sisik />
      <div className="relative w-full max-w-sm border-t-4 border-coral-500 bg-white p-7 shadow-float">
        <Logo size="md" />
        <h1 className="mt-6 text-2xl text-ocean-900">Panel pengelola</h1>
        <div className="mt-4 grid grid-cols-2 border border-line text-sm font-semibold" role="tablist" aria-label="Cara masuk">
          <button type="button" role="tab" aria-selected={tab === "owner"} onClick={() => setTab("owner")} className={`py-2 ${tab === "owner" ? "bg-ocean-900 text-white" : "text-ink/70"}`}>Pemilik</button>
          <button type="button" role="tab" aria-selected={tab === "staff"} onClick={() => setTab("staff")} className={`py-2 ${tab === "staff" ? "bg-ocean-900 text-white" : "text-ink/70"}`}>Tim (WhatsApp)</button>
        </div>
        {tab === "owner" ? (
          <form action={action}>
            <p className="mt-4 text-sm text-mute">Masuk untuk mengelola pesanan, produk, dan pelanggan.</p>
            <div className="mt-4 space-y-4">
              <Field label="Email"><input name="email" type="email" className="input" autoComplete="username" placeholder="pemilik@dipasaria.com" /></Field>
              <Field label="Kata sandi"><input name="password" type="password" className="input" autoComplete="current-password" required /></Field>
            </div>
            {state?.error && <p className="mt-3 text-sm text-gold-ink">{state.error}</p>}
            <button className="btn-primary mt-5 w-full" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Masuk"}</button>
            {demo && <p className="mt-4 text-xs text-mute">Mode demo (tanpa database): masuk dengan kata sandi demo.</p>}
          </form>
        ) : (
          <div className="mt-4">
            <p className="mb-4 text-sm text-mute">Untuk pengemas, kurir, dan keuangan. Nomor Anda didaftarkan pemilik di menu Tim.</p>
            <StaffLogin />
          </div>
        )}
      </div>
    </main>
  );
}
