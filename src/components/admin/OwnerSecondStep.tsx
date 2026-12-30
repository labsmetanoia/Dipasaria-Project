"use client";
// Owner sign-in, second step: the 6-digit code from an authenticator app (Google Authenticator, Microsoft
// Authenticator, Authy, 1Password…). The first time, the app is set up here: scan the QR code, then type its code.
import { useState, useTransition } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { adminLogoutAction, ownerCodeAction, ownerEnrollAction } from "@/actions/admin";
import { Logo } from "@/components/Logo";
import { Sisik } from "@/components/site/Decor";
import { Field } from "@/components/ui";

export function OwnerSecondStep({ mode }: { mode: "code" | "enroll" }) {
  const [pending, start] = useTransition();
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ factorId: string; qr: string; secret: string } | null>(null);

  const begin = () => start(async () => {
    setErr(null);
    const r = await ownerEnrollAction();
    if (!r.ok) { setErr(r.error); return; }
    setSetup(r.data); setCode("");
  });
  const verify = () => start(async () => {
    setErr(null);
    const r = await ownerCodeAction(code, setup?.factorId);
    if (!r.ok) { setErr(r.error); setCode(""); return; }
    window.location.assign("/admin");
  });

  const codeForm = (
    <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="mt-4 space-y-4" data-owner-code>
      <Field label="Kode 6 angka dari aplikasi autentikator">
        <input className="input tracking-[0.3em]" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
      </Field>
      <button className="btn-primary w-full" disabled={pending || code.length !== 6}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "enroll" ? "Aktifkan dan masuk" : "Masuk"}</button>
    </form>
  );

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ocean-950 px-4">
      <Sisik />
      <div className="relative w-full max-w-sm border-t-4 border-coral-500 bg-white p-7 shadow-float">
        <Logo size="md" />
        <h1 className="mt-6 flex items-center gap-2 text-2xl text-ocean-900"><ShieldCheck className="h-6 w-6 text-coral-500" />Verifikasi dua langkah</h1>
        {mode === "code" ? (
          <>
            <p className="mt-3 text-sm text-mute">Kata sandi benar. Buka aplikasi autentikator di ponsel Anda dan masukkan kode Dipasaria yang tampil sekarang.</p>
            {codeForm}
          </>
        ) : !setup ? (
          <>
            <p className="mt-3 text-sm text-ink/80">Akun pemilik wajib memakai verifikasi dua langkah. Sekali saja, pasang aplikasi autentikator di ponsel Anda (misalnya Google Authenticator atau Microsoft Authenticator). Setelah itu, setiap kali masuk Anda memasukkan kata sandi dan kode 6 angka dari aplikasi itu.</p>
            <button type="button" className="btn-primary mt-5 w-full" disabled={pending} onClick={begin} data-owner-enroll>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Siapkan aplikasi autentikator"}</button>
          </>
        ) : (
          <>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-ink/80">
              <li>Di aplikasi autentikator, pilih tambah akun, lalu pindai kode QR ini.</li>
              <li>Masukkan kode 6 angka yang muncul untuk Dipasaria.</li>
            </ol>
            {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data URL from Supabase, not a remote image */}
            <img src={setup.qr} alt="Kode QR untuk aplikasi autentikator" className="mx-auto mt-4 h-44 w-44" data-owner-qr />
            <details className="mt-2 text-xs text-mute">
              <summary className="cursor-pointer">Tidak bisa memindai? Ketik kunci ini</summary>
              <p className="mt-1 break-all font-mono text-ink" data-owner-secret>{setup.secret}</p>
              <p className="mt-1">Simpan kunci ini juga di aplikasi kedua (ponsel lain atau pengelola kata sandi) sebagai cadangan bila ponsel hilang.</p>
            </details>
            {codeForm}
          </>
        )}
        {err && <p className="mt-3 text-sm text-gold-ink" role="alert">{err}</p>}
        <form action={adminLogoutAction} className="mt-4"><button className="btn-ghost w-full text-sm">Batal, keluar</button></form>
      </div>
    </main>
  );
}
