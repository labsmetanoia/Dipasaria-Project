// Chef's yield and portion-cost calculator: a public page for restaurant buyers. Visitors see household prices;
// a signed-in restaurant sees its own (wholesale, discount and contract prices), so the wholesale list stays private.
import type { Metadata } from "next";
import Link from "next/link";
import { getRepo } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { getCurrentAccount } from "@/lib/auth";
import { unitPrice } from "@/lib/pricing";
import { nowJakarta } from "@/lib/format";
import { yieldFromNote } from "@/lib/yieldCalc";
import { pageMeta } from "@/lib/seo";
import { YieldCalculator, type CalcItem } from "@/components/site/YieldCalculator";
import { publicSettings } from "@/lib/contact";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "Kalkulator rendemen dan biaya per porsi ikan",
  description: "Hitung biaya per porsi ikan dan udang untuk restoran: rendemen fillet, biaya per kg daging yang terpakai, dan berapa kg yang perlu dibeli untuk sejumlah porsi, dengan harga Dipasaria hari ini.",
  path: "/restoran/kalkulator",
});

export default async function YieldCalculatorPage() {
  const repo = await getRepo();
  const [{ locale }, products, settings, session] = await Promise.all([getT(), repo.getProducts(), repo.getSettings(), getCurrentAccount()]);
  const en = locale === "en";
  const account = session && session.status === "approved" ? await repo.getAccount(session.id) : null;
  const segment = account ? "business" : "retail";
  const today = nowJakarta().date;
  // fish, shrimp and squid sold by the kilo, every-day catalogue (seasonal boxes and packs are not by the kilo)
  const items: CalcItem[] = products
    .filter((p) => p.is_active && !p.campaign_id)
    .flatMap((p) => p.variants.filter((v) => v.is_active && v.unit === "kg" && (segment === "business" || !v.business_only)).map((v) => ({
      id: v.id,
      label: `${en && p.name_en ? p.name_en : p.name} · ${en && v.label_en ? v.label_en : v.label}`,
      price: unitPrice(v, segment, account, today),
      preps: [
        { id: "", label: en ? "Whole, as delivered" : "Utuh, seperti diterima", surcharge: 0, yieldPct: null },
        ...p.prep_options.map((o) => ({ id: o.id, label: en && o.label_en ? o.label_en : o.label, surcharge: o.surcharge, yieldPct: yieldFromNote(o.note, o.note_en) })),
      ],
    })));
  return (
    <div className="container-x max-w-5xl space-y-6 py-10 md:py-14">
      <div>
        <Link href="/restoran" className="text-sm text-gold-ink">← {en ? "For restaurants" : "Untuk restoran"}</Link>
        <h1 className="mt-2 text-[2.6rem] sm:text-[3.2rem]">{en ? "Yield and cost per portion" : "Rendemen dan biaya per porsi"}</h1>
        <p className="max-w-3xl font-sans text-sm text-mute">{en
          ? "Fish is bought by the kilo but sold by the plate. Pick a fish, its preparation and your portion size to see what the meat on the plate really costs, and how much to order for the portions you sell."
          : "Ikan dibeli per kilo, tetapi dijual per piring. Pilih ikan, cara penyiapan dan berat porsi Anda untuk melihat biaya sebenarnya dari daging yang sampai ke piring, dan berapa yang perlu dipesan untuk porsi yang Anda jual."}</p>
      </div>
      <YieldCalculator items={items} en={en} business={Boolean(account)} accountName={account?.business_name ?? null} whatsapp={publicSettings(settings).whatsapp_number} />
    </div>
  );
}
