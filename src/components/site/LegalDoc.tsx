// Layout for the rules pages (terms of sale, guarantee and returns): numbered sections, plain language, last-updated date.
import Link from "@/components/Link";
import type { ReactNode } from "react";

export type LegalSection = { h: string; p: ReactNode[] };

export function LegalDoc({ updated, intro, sections, related }: { updated: string; intro: ReactNode; sections: LegalSection[]; related: Array<{ href: string; label: string }> }) {
  return (
    <section className="container-x py-14">
      <div className="mx-auto max-w-2xl font-sans text-[15.5px] leading-[1.75] text-ink/85">
        <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-mute">{updated}</p>
        <div className="mt-4">{intro}</div>
        <ol className="mt-10 space-y-9">
          {sections.map((s, i) => (
            <li key={s.h} id={`s${i + 1}`}>
              <h2 className="font-display text-[1.5rem] font-bold uppercase leading-tight text-ocean-950">{i + 1}. {s.h}</h2>
              <div className="mt-3 space-y-3">{s.p.map((x, k) => <p key={k}>{x}</p>)}</div>
            </li>
          ))}
        </ol>
        <p className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-6 text-[13px] font-semibold">
          {related.map((r) => <Link key={r.href} href={r.href} className="text-gold-ink underline">{r.label}</Link>)}
        </p>
      </div>
    </section>
  );
}

/** "Penjual: PT X (NIB …), alamat …" from the settings, whatever the owner has filled in. */
export function sellerLine(s: { legal_name: string | null; nib: string | null; legal_address: string | null; address_line: string; store_name: string }, en: boolean): string {
  const name = s.legal_name || s.store_name;
  const nib = s.nib ? (en ? ` (business registration no. ${s.nib})` : ` (NIB ${s.nib})`) : "";
  const addr = s.legal_address || s.address_line;
  return `${name}${nib}${addr ? `, ${addr}` : ""}`;
}
