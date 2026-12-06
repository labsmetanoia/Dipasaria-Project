"use client";
// Spec cards of one restaurant: per size, the cut, the portion weight, the packing and a note, as agreed with the chef.
// Saving a card for a size that already has one replaces it.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { deleteAccountSpecAction, saveAccountSpecAction } from "@/actions/service";
import { specLine } from "@/lib/specs";
import { Field } from "@/components/ui";
import type { AccountSpec } from "@/lib/types";

export type SpecProduct = { id: string; name: string; variants: Array<{ id: string; label: string }>; prep_options: Array<{ id: string; label: string; surcharge: number }> };

const empty = { variant_id: "", prep_option_id: "", portion_g: "", packing: "", note: "" };

export function SpecCardsAdmin({ accountId, specs, products }: { accountId: string; specs: AccountSpec[]; products: SpecProduct[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [productId, setProductId] = useState("");
  const [form, setForm] = useState(empty);
  const product = products.find((p) => p.id === productId);
  const productOf = (variantId: string) => products.find((p) => p.variants.some((v) => v.id === variantId));

  const edit = (s: AccountSpec) => {
    const p = productOf(s.variant_id);
    setProductId(p?.id ?? "");
    setForm({ variant_id: s.variant_id, prep_option_id: s.prep_option_id ?? "", portion_g: s.portion_g ? String(s.portion_g) : "", packing: s.packing, note: s.note });
    setErr(null);
  };
  const save = () => start(async () => {
    setErr(null);
    const r = await saveAccountSpecAction({ account_id: accountId, ...form, prep_option_id: form.prep_option_id || null, portion_g: form.portion_g || null });
    if (!r.ok) { setErr(r.error); return; }
    setForm(empty); setProductId("");
    router.refresh();
  });
  const remove = (s: AccountSpec) => start(async () => {
    if (!confirm("Hapus kartu spesifikasi ini?")) return;
    const r = await deleteAccountSpecAction(s.id, accountId);
    if (!r.ok) setErr(r.error); else router.refresh();
  });

  return (
    <div className="space-y-4">
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[560px] text-sm" data-spec-list>
          <thead><tr className="border-b border-line text-left text-xs text-mute"><th className="px-4 py-2">Produk</th><th className="py-2 pr-2">Spesifikasi</th><th className="py-2 pr-4" /></tr></thead>
          <tbody>
            {specs.map((s) => {
              const p = productOf(s.variant_id);
              const v = p?.variants.find((x) => x.id === s.variant_id);
              return (
                <tr key={s.id} className="border-b border-line/60" data-spec={s.variant_id}>
                  <td className="px-4 py-2"><b>{p?.name ?? s.variant_id}</b> <span className="text-mute">{v?.label}</span></td>
                  <td className="py-2 pr-2">{specLine(s, p)}</td>
                  <td className="whitespace-nowrap py-2 pr-4 text-right">
                    <button type="button" onClick={() => edit(s)} className="btn-ghost px-2 py-1 text-xs">Ubah</button>
                    <button type="button" onClick={() => remove(s)} disabled={pending} className="btn-ghost px-2 py-1 text-xs" aria-label={`Hapus kartu ${p?.name ?? ""}`}><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              );
            })}
            {specs.length === 0 && <tr><td colSpan={3} className="px-4 py-4 text-center text-mute">Belum ada kartu spesifikasi.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="card p-4" data-spec-form>
        <h2 className="text-[1.15rem]">{form.variant_id && specs.some((s) => s.variant_id === form.variant_id) ? "Ubah kartu" : "Kartu baru"}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Produk">
            <select className="input" value={productId} onChange={(e) => { setProductId(e.target.value); const p = products.find((x) => x.id === e.target.value); setForm({ ...form, variant_id: p?.variants[0]?.id ?? "", prep_option_id: "" }); }}>
              <option value="">Pilih produk</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Ukuran">
            <select className="input" value={form.variant_id} onChange={(e) => setForm({ ...form, variant_id: e.target.value })} disabled={!product}>
              {(product?.variants ?? []).map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Cara penyiapan">
            <select className="input" value={form.prep_option_id} onChange={(e) => setForm({ ...form, prep_option_id: e.target.value })} disabled={!product}>
              <option value="">Utuh / tanpa penyiapan</option>
              {(product?.prep_options ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Berat per porsi (gram)" hint="Kosongkan bila tidak dipotong porsi"><input className="input" inputMode="numeric" value={form.portion_g} onChange={(e) => setForm({ ...form, portion_g: e.target.value.replace(/\D/g, "") })} placeholder="150" /></Field>
          <Field label="Kemasan"><input className="input" value={form.packing} maxLength={120} onChange={(e) => setForm({ ...form, packing: e.target.value })} placeholder="Vakum per 1 kg, label nama dapur" /></Field>
          <Field label="Catatan untuk pengemas"><input className="input" value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Tanpa kulit, sisakan kepala untuk kaldu" /></Field>
        </div>
        {err && <p className="mt-2 text-sm text-gold-ink" role="alert">{err}</p>}
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={save} disabled={pending || !form.variant_id} className="btn-primary text-sm">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan kartu"}</button>
          {(form.variant_id || productId) && <button type="button" onClick={() => { setForm(empty); setProductId(""); setErr(null); }} className="btn-ghost text-sm">Batal</button>}
        </div>
      </div>
    </div>
  );
}
