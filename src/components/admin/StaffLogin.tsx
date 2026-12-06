"use client";
// Team sign-in on the login page: WhatsApp number, then the 6-digit code.
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { requestStaffCodeAction, verifyStaffCodeAction } from "@/actions/staff";
import { Field } from "@/components/ui";

export function StaffLogin() {
  const [pending, start] = useTransition();
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [demo, setDemo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const ask = () => start(async () => {
    setErr(null);
    const r = await requestStaffCodeAction(phone);
    if (!r.ok) { setErr(r.error); return; }
    setSentTo(r.data.phone); setDemo(r.data.demoCode ?? null); setCode("");
  });
  const verify = () => start(async () => {
    setErr(null);
    const r = await verifyStaffCodeAction(sentTo ?? phone, code);
    if (!r.ok) { setErr(r.error); return; }
    window.location.assign(r.data.home);
  });

  return (
    <div data-staff-login>
      {!sentTo ? (
        <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="space-y-4">
          <Field label="Nomor WhatsApp"><input className="input" inputMode="tel" autoComplete="tel" placeholder="0812…" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
          <button className="btn-primary w-full" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Kirim kode"}</button>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="space-y-4">
          <p className="text-sm text-ink/80">Bila nomor <b>+{sentTo}</b> terdaftar sebagai tim, kode 6 angka sudah dikirim ke WhatsApp nomor itu. Kode berlaku 10 menit.</p>
          {demo && <p className="bg-sand-50 px-3 py-2 text-sm" data-demo-code>Mode demo, kode Anda: <b className="tabular-nums">{demo}</b></p>}
          <Field label="Kode dari WhatsApp"><input className="input tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required /></Field>
          <button className="btn-primary w-full" disabled={pending || code.length !== 6}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Masuk"}</button>
          <button type="button" className="btn-ghost w-full text-sm" onClick={() => { setSentTo(null); setErr(null); }}>Ganti nomor</button>
        </form>
      )}
      {err && <p className="mt-3 text-sm text-gold-ink" role="alert">{err}</p>}
    </div>
  );
}
