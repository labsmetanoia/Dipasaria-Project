"use client";
import { useState } from "react";
import Link from "@/components/Link";
import { MessageCircle } from "lucide-react";
import { inputError, kgForPortions, portionCost } from "@/lib/yieldCalc";
import { rupiah, waLink } from "@/lib/format";

export interface CalcItem { id: string; label: string; price: number; preps: Array<{ id: string; label: string; surcharge: number; yieldPct: number | null }> }

const num = (s: string) => Number(String(s).replace(",", "."));
const dec = (n: number) => String(n).replace(".", ",");

export function YieldCalculator({ items, en, business, accountName, whatsapp }: { items: CalcItem[]; en: boolean; business: boolean; accountName: string | null; whatsapp: string }) {
  const first = items.find((i) => i.preps.some((p) => p.yieldPct)) ?? items[0];
  const [itemId, setItemId] = useState(first?.id ?? "");
  const item = items.find((i) => i.id === itemId);
  const firstPrep = (it?: CalcItem) => it?.preps.find((p) => p.yieldPct) ?? it?.preps[0];
  const [prepId, setPrepId] = useState(firstPrep(first)?.id ?? "");
  const prep = item?.preps.find((p) => p.id === prepId) ?? item?.preps[0];
  const [yieldPct, setYieldPct] = useState(String(firstPrep(first)?.yieldPct ?? 100));
  const [portion, setPortion] = useState("150");
  const [perWeek, setPerWeek] = useState("100");

  const pick = (id: string) => { const it = items.find((i) => i.id === id); setItemId(id); const p = firstPrep(it); setPrepId(p?.id ?? ""); setYieldPct(String(p?.yieldPct ?? 100)); };
  const pickPrep = (id: string) => { setPrepId(id); const p = item?.preps.find((x) => x.id === id); setYieldPct(String(p?.yieldPct ?? 100)); };

  const input = { pricePerKg: (item?.price ?? 0) + (prep?.surcharge ?? 0), yieldPct: num(yieldPct), portionG: num(portion) };
  const err = inputError(input);
  const res = err ? null : portionCost(input);
  const kg = err ? 0 : kgForPortions(num(perWeek), input);
  const ask = `${en ? "Hello Dipasaria, I'd like a price quotation for" : "Halo Dipasaria, saya ingin penawaran harga untuk"} ${item?.label ?? ""}${prep?.id ? ` (${prep.label})` : ""}, ${en ? "about" : "sekitar"} ${dec(kg)} kg ${en ? "a week" : "per minggu"}.${accountName ? ` (${accountName})` : ""}`;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" data-yield-calc>
      <div className="card space-y-4 p-5">
        <label className="block font-sans text-sm font-semibold">{en ? "Fish or seafood" : "Ikan atau seafood"}
          <select className="input mt-1" value={itemId} onChange={(e) => pick(e.target.value)}>{items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</select>
        </label>
        <label className="block font-sans text-sm font-semibold">{en ? "Preparation" : "Cara penyiapan"}
          <select className="input mt-1" value={prepId} onChange={(e) => pickPrep(e.target.value)}>{item?.preps.map((p) => <option key={p.id || "whole"} value={p.id}>{p.label}{p.surcharge ? ` (+${rupiah(p.surcharge)}/kg)` : ""}</option>)}</select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block font-sans text-sm font-semibold">{en ? "Yield (%)" : "Rendemen (%)"}
            <input className="input mt-1" inputMode="decimal" value={yieldPct} onChange={(e) => setYieldPct(e.target.value)} />
            <span className="mt-0.5 block text-xs font-normal text-mute">{prep?.yieldPct ? (en ? `Our figure for this preparation: ±${prep.yieldPct}%` : `Angka kami untuk penyiapan ini: ±${prep.yieldPct}%`) : (en ? "Enter your kitchen's own figure" : "Isi angka dapur Anda sendiri")}</span>
          </label>
          <label className="block font-sans text-sm font-semibold">{en ? "Portion (grams of meat)" : "Porsi (gram daging)"}
            <input className="input mt-1" inputMode="numeric" value={portion} onChange={(e) => setPortion(e.target.value.replace(/[^\d]/g, ""))} />
          </label>
        </div>
        <label className="block font-sans text-sm font-semibold">{en ? "Portions sold per week" : "Porsi terjual per minggu"}
          <input className="input mt-1" inputMode="numeric" value={perWeek} onChange={(e) => setPerWeek(e.target.value.replace(/[^\d]/g, ""))} />
        </label>
        <p className="font-sans text-xs text-mute">{business
          ? (en ? `Prices for ${accountName}: your wholesale price, discount and contract prices, today.` : `Harga untuk ${accountName}: harga grosir, diskon, dan harga kontrak Anda hari ini.`)
          : <>{en ? "Household prices are shown. Restaurants see their wholesale price after signing in; " : "Yang tampil adalah harga rumah tangga. Restoran melihat harga grosir setelah masuk. Silakan "}<Link href="/akun" className="font-semibold text-gold-ink">{en ? "sign in" : "masuk"}</Link>{en ? " or " : " atau "}<Link href="/restoran#daftar" className="font-semibold text-gold-ink">{en ? "register" : "daftar"}</Link>.</>}</p>
      </div>

      <div className="card space-y-4 bg-ocean-950 p-5 text-white" data-yield-result>
        {err || !res ? <p className="text-sm text-coral-500" role="alert">{err}</p> : (
          <>
            <dl className="grid grid-cols-2 gap-4">
              <div><dt className="font-sans text-xs text-white/60">{en ? "Price per kg bought" : "Harga beli per kg"}</dt><dd className="font-display text-2xl font-bold" data-calc="kg">{rupiah(input.pricePerKg)}</dd></div>
              <div><dt className="font-sans text-xs text-white/60">{en ? "Cost per kg on the plate" : "Biaya per kg daging terpakai"}</dt><dd className="font-display text-2xl font-bold" data-calc="usable">{rupiah(res.perUsableKg)}</dd></div>
              <div><dt className="font-sans text-xs text-white/60">{en ? `Cost per ${dec(num(portion))} g portion` : `Biaya per porsi ${dec(num(portion))} g`}</dt><dd className="font-display text-4xl font-bold text-coral-500" data-calc="portion">{rupiah(res.perPortion)}</dd></div>
              <div><dt className="font-sans text-xs text-white/60">{en ? "Portions per kg bought" : "Porsi per kg yang dibeli"}</dt><dd className="font-display text-2xl font-bold" data-calc="portions">{dec(res.portionsPerKg)}</dd></div>
            </dl>
            <p className="border-t border-white/15 pt-3 font-sans text-sm" data-calc="week">{en ? `For ${num(perWeek)} portions a week, order about ` : `Untuk ${num(perWeek)} porsi per minggu, pesan sekitar `}<b>{dec(kg)} kg</b>{en ? ` a week (${rupiah(Math.round(kg * input.pricePerKg))}).` : ` per minggu (${rupiah(Math.round(kg * input.pricePerKg))}).`}</p>
            <p className="font-sans text-xs text-white/60">{en ? "Fish is weighed and invoiced on the actual weight; yields vary by size and by cutter. Use your own trial figures when you have them." : "Ikan ditimbang dan ditagih sesuai berat sebenarnya. Rendemen berbeda menurut ukuran ikan dan orang yang memotongnya. Pakai angka uji coba dapur Anda bila sudah ada."}</p>
            {whatsapp && <a href={waLink(whatsapp, ask)} target="_blank" rel="noreferrer" className="btn bg-coral-500 text-ocean-950 hover:bg-coral-500/90"><MessageCircle className="h-4 w-4" /> {en ? "Ask for a quotation" : "Minta penawaran"}</a>}
          </>
        )}
      </div>
    </div>
  );
}
