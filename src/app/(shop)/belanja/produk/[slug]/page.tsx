import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { ClipboardList, CalendarDays, Fish, Truck } from "lucide-react";
import { getRepo } from "@/lib/data";
import { getCurrentAccount } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { pick } from "@/lib/i18n";
import { fmt } from "@/lib/i18n/dict";
import { ProductArt } from "@/components/ProductArt";
import { ProductGallery } from "@/components/shop/ProductGallery";
import { isBundledPhoto } from "@/lib/content/images";
import { ProductSheet } from "@/components/shop/ProductSheet";
import { ProductCard, defaultVariant } from "@/components/shop/ProductCard";
import { QuickAdd } from "@/components/shop/QuickAdd";
import { SectionHead, StepsStrip, Band } from "@/components/site/Sections";
import { MarqueeBand } from "@/components/site/Decor";
import { segmentOf } from "@/lib/pricing";
import { rupiah } from "@/lib/format";
import { NOINDEX, breadcrumbLd, pageMeta, productDescription, productLd, productTitle } from "@/lib/seo";
import { JsonLd } from "@/components/JsonLd";
import { Stars } from "@/components/shop/RatingForm";
import { WeeklyContents } from "@/components/shop/WeeklyContents";
import { RATING_MIN_SHOWN } from "@/lib/config";
import { TrackView } from "@/components/Track";
import { recipesForProduct } from "@/lib/content/recipes";
import { recipeTotal, resolveRecipe } from "@/lib/content/recipe-items";
import { RecipeCard } from "@/components/site/RecipeCard";
import { campaignState, everyday, isListed, preorderBadge, preorderFacts } from "@/lib/campaigns";
import { nowJakarta, slotWindows } from "@/lib/format";
import type { Campaign, Settings } from "@/lib/types";
import { contentsCurrent } from "@/lib/curated";
import { otpChannel } from "@/lib/customer";

/** The listed campaign of a pre-order product; null when the product is everyday, undefined when its campaign is not public. */
function campaignOf(campaignId: string | null | undefined, campaigns: Campaign[], settings: Settings): Campaign | null | undefined {
  if (!campaignId) return null;
  const c = campaigns.find((x) => x.id === campaignId);
  return c && isListed(c, nowJakarta(), settings.cutoff_time) ? c : undefined;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const repo = await getRepo();
  const [p, settings, campaigns] = await Promise.all([repo.getProductBySlug(slug), repo.getSettings(), repo.getCampaigns()]);
  if (!p || campaignOf(p.campaign_id, campaigns, settings) === undefined) return { title: "Produk tidak ditemukan", robots: NOINDEX };
  return pageMeta({ title: productTitle(p), description: productDescription(p, settings.cutoff_time), path: `/belanja/produk/${p.slug}`, image: p.image_url });
}

const FAQ = {
  id: [["Bagaimana cara menyimpannya?", "Simpan ikan segar pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan. Simpan produk beku pada suhu −18 °C. Cairkan semalaman di rak bawah kulkas, jangan pada suhu ruang."], ["Mengapa total pesanan masih perkiraan?", "Produk bertanda “Ditimbang” dijual per kg dan ditimbang setelah disiapkan. Tagihan akhir kami kirim lewat WhatsApp sebelum pesanan berangkat. Anda membayar sesuai berat akhir."], ["Bisakah saya memilih hari pengiriman?", "Bisa. Pesan sebelum pukul 20.00 WIB untuk pengiriman besok, atau pilih hingga 6 hari ke depan. Jam pengiriman rumah tangga: pukul {retail}. Dapur usaha dengan akun bisnis: pukul {business}."], ["Bagaimana jika produk kurang segar?", "Kirim foto lewat WhatsApp dalam 2 jam setelah pesanan diterima. Kami ganti pada pengiriman berikutnya, atau kami kembalikan dana Anda."]],
  en: [["How should I store it?", "Fresh fish: 0–4 °C, cook within 24 hours or freeze right away. Frozen products: −18 °C, thaw overnight in the fridge, never at room temperature."], ["Why is my order total “estimated”?", "Weighed items are sold per kg and weighed after preparation. The final invoice is sent on WhatsApp before dispatch; you pay the final weight."], ["Can I choose my delivery day?", "Yes. Order before 20:00 WIB for tomorrow, or pick up to 6 days ahead. Households: {retail}. Kitchens with a business account: {business}."], ["What if it isn't fresh?", "Send a photo on WhatsApp within 2 hours of delivery. We replace on the next delivery or refund."]],
};

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const repo = await getRepo();
  const [product, account, categories, products, { locale, t }, ratings, campaigns, settings, lotPhotos] = await Promise.all([repo.getProductBySlug(slug), getCurrentAccount(), repo.getCategories(), repo.getProducts().then(everyday), getT(), repo.productRatings(), repo.getCampaigns(), repo.getSettings(), repo.lotPhotos(nowJakarta().date)]);
  if (!product) notFound();
  // a restaurant's spec cards for this product's sizes: their preparation is pre-selected
  const specPrep = account ? Object.fromEntries((await repo.listAccountSpecs(account.id)).filter((sp) => product.variants.some((v) => v.id === sp.variant_id)).map((sp) => [sp.variant_id, sp.prep_option_id])) : {};
  // delivery windows in the FAQ come from the slots switched on in the back-office
  const slots = await repo.getSlots();
  const faq = FAQ[locale].map(([q, a]) => [q, a.replace("{retail}", slotWindows(slots, "retail", locale) || "-").replace("{business}", slotWindows(slots, "business", locale) || "-")]);
  // this morning's lot of this product, photographed at the auction (the latest one when there are several)
  const lot = lotPhotos.filter((l) => l.product_id === product.id).at(-1) ?? null;
  // a pre-order product is public while its campaign is switched on and not over
  const campaign = campaignOf(product.campaign_id, campaigns, settings);
  if (campaign === undefined) notFound();
  const badge = campaign ? preorderBadge(campaign, campaignState(campaign, nowJakarta(), settings.cutoff_time), locale === "en") : null;
  // stars appear once enough customers have rated the product, so one early opinion does not define it
  const rated = ratings[product.id] && ratings[product.id].count >= RATING_MIN_SHOWN ? ratings[product.id] : null;
  const cat = categories.find((c) => c.id === product.category_id);
  const segment = segmentOf(account);
  const related = products.filter((p) => p.category_id === product.category_id && p.id !== product.id && p.available_today).slice(0, 4);
  const pairs = products.filter((p) => p.category_id !== product.category_id && p.is_featured && p.available_today && !p.variants[0]?.business_only).slice(0, 3);
  const catName = cat ? pick(locale, cat.name, cat.name_en) : "";
  const en = locale === "en";
  const name = en && product.name_en ? product.name_en : product.name;
  // Only the product's own photo: generic category or kitchen shots would show other fish than the one named. Today's lot
  // photo (when the owner took one) is shown next to the title. Photos that ship with the site are labelled as
  // illustrations until the owner uploads their own (an uploaded photo has a storage address, not /images/...).
  const gallery = product.image_url ? [product.image_url] : [];
  const illustrative = isBundledPhoto(product.image_url) ? (en ? "Illustrative photo · your order is photographed when weighed" : "Foto ilustrasi · pesanan Anda difoto saat ditimbang") : undefined;
  const specs: Array<[string, string]> = [
    [en ? "Species" : "Jenis", product.scientific_name ? `${en ? product.name : product.name_en ?? ""} (${product.scientific_name})` : (en ? product.name : product.name_en ?? product.name)],
    [en ? "Origin" : "Asal", pick(locale, product.origin, product.origin_en)],
    [en ? "Storage" : "Penyimpanan", `${t.storage[product.storage_class]} · ${pick(locale, product.storage_note, product.storage_note_en)}`],
    [en ? "Sizes" : "Ukuran", product.variants.filter((v) => v.is_active).map((v) => pick(locale, v.label, v.label_en)).join(" · ")],
    ...(product.prep_options.length ? [[en ? "Preparation" : "Cara penyiapan", product.prep_options.map((o) => pick(locale, o.label, o.label_en)).join(" · ")] as [string, string]] : []),
    [en ? "Pricing" : "Harga", product.is_catch_weight ? (en ? "Per kg, weighed after preparation" : "Per kg, ditimbang setelah disiapkan") : (en ? "Fixed price per pack" : "Harga tetap per kemasan")],
  ];
  const stepIcons = [<ClipboardList key="a" className="h-5 w-5" />, <CalendarDays key="b" className="h-5 w-5" />, <Fish key="c" className="h-5 w-5" />, <Truck key="d" className="h-5 w-5" />];
  const steps = en ? ["Choose products, sizes and preparation", "Pick a delivery day and slot", "We auction, weigh and prepare at dawn", "Delivered cold to your door"] : ["Pilih produk, ukuran, dan cara penyiapan", "Tentukan hari dan jam pengiriman", "Kami pilih, siapkan, dan timbang saat subuh", "Diantar dingin sampai ke pintu Anda"];
  const cookWith = recipesForProduct(product.variants.map((v) => v.id)).slice(0, 3);
  const jsonLd = [...[productLd(product, cat, rated, badge?.open ?? false)].filter((x) => x !== null), breadcrumbLd([["Belanja", "/belanja"], ...(cat ? [[cat.name, `/belanja/kategori/${cat.slug}`] as [string, string]] : []), [product.name, `/belanja/produk/${product.slug}`]])];
  return (
    <>
      <JsonLd data={jsonLd} />
      <TrackView event="product_view" productId={product.id} />
      <section className="bg-white">
        <div className="grid lg:grid-cols-2">
          <div className="lg:sticky lg:top-[104px] lg:self-start">
            <ProductGallery images={gallery} icon={product.icon} storage={product.storage_class} alt={name} badge={product.is_catch_weight ? `± ${t.shop.weighed}` : undefined} caption={illustrative} />
          </div>
          <div className="px-5 py-8 sm:px-10 lg:px-14 lg:py-14">
            <nav aria-label="Breadcrumb" className="font-sans text-[10.5px] font-bold uppercase tracking-[0.18em] text-mute"><Link href="/belanja" className="hover:text-gold-ink">{t.common.shop}</Link> / {cat && <Link href={`/belanja/kategori/${cat.slug}`} className="hover:text-gold-ink">{catName}</Link>}</nav>
            <h1 className="mt-3 text-[2.6rem] sm:text-[3.4rem]">{name}</h1>
            {rated && <p className="mt-2 flex items-center gap-2 font-sans text-[13px]"><Stars value={rated.average} /><b>{rated.average.toFixed(1).replace(".", en ? "." : ",")}</b><span className="text-mute">{en ? `from ${rated.count} customers who received it` : `dari ${rated.count} pelanggan yang sudah menerimanya`}</span></p>}
            <p className="mt-1 font-sans text-[13px] text-mute">{en ? product.name : product.name_en}{product.scientific_name && <i> · {product.scientific_name}</i>}</p>
            <WeeklyContents product={product} en={en} />
            {lot && (
              <figure className="mt-5 flex items-center gap-4 border border-line bg-sand-50 p-3" data-lot-photo>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={lot.photo_url} alt={en ? `This morning's lot ${lot.lot_code}` : `Lot pagi ini ${lot.lot_code}`} className="h-24 w-24 flex-none object-cover sm:h-28 sm:w-28" />
                <figcaption className="font-sans text-[13px] leading-relaxed">
                  <span className="block text-[10.5px] font-bold uppercase tracking-[0.18em] text-gold-ink">{en ? "This morning's lot" : "Foto lot pagi ini"}</span>
                  {cat?.is_seafood ? (en ? "Bought at the Muara Baru auction" : "Dibeli di lelang Muara Baru") : (en ? "Received from the supplier" : "Diterima dari pemasok")}{lot.bought_at ? ` ${en ? "at" : "pukul"} ${new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).format(new Date(lot.bought_at)).replace(":", ".")}` : ""}{en ? ", photographed on the spot." : ", difoto di tempat."}
                  <span className="block font-mono text-[11px] text-mute">Lot {lot.lot_code}</span>
                </figcaption>
              </figure>
            )}
            {campaign && badge && (
              <div className="mt-5 border-l-4 border-coral-500 bg-sand-50 px-4 py-3" data-preorder-panel>
                <p className="font-sans text-[10.5px] font-bold uppercase tracking-[0.18em] text-gold-ink">{badge.text}</p>
                <dl className="mt-2 grid gap-2 font-sans text-[12.5px] sm:grid-cols-3">{preorderFacts(campaign, settings.cutoff_time, en).map(([k, v]) => <div key={k}><dt className="text-mute">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
                <Link href={`/belanja/musim/${campaign.slug}`} className="mt-2 inline-block font-sans text-[12px] font-bold text-gold-ink underline">{en ? `All ${campaign.name_en || campaign.name} pre-orders` : `Semua pre-order ${campaign.name}`} →</Link>
              </div>
            )}
            <div className="mt-6"><ProductSheet product={product} account={account} locked={badge && !badge.open ? badge.text : !contentsCurrent(product) ? (en ? "Contents not written yet" : "Isi minggu ini belum tersedia") : null} weeklyBox={otpChannel() !== null} specPrep={specPrep} /></div>
            {pairs.length > 0 && (
              <div className="mt-8">
                <p className="eyebrow">{en ? "Often bought together" : "Sering dibeli bersama"}</p>
                <ul className="mt-3 divide-y divide-line border border-line bg-sand-50">
                  {pairs.map((p) => { const v = defaultVariant(p, segment)!; return (
                    <li key={p.id} className="flex items-center gap-3 p-2.5">
                      <Link href={`/belanja/produk/${p.slug}`} className="h-12 w-12 flex-none overflow-hidden tile-bg"><ProductArt icon={p.icon} storage={p.storage_class} image={p.image_url} alt={p.name} /></Link>
                      <div className="min-w-0 flex-1"><Link href={`/belanja/produk/${p.slug}`} className="block truncate font-display text-[16px] font-bold uppercase leading-none hover:text-gold-ink">{en && p.name_en ? p.name_en : p.name}</Link><p className="font-sans text-[12px] text-mute">{rupiah(segment === "business" ? v.price_business : v.price_retail)}/{t.unit[v.unit]}</p></div>
                      <QuickAdd product={p} variant={v} />
                    </li>); })}
                </ul>
              </div>
            )}
            <div className="mt-8">
              <p className="eyebrow">{en ? "Product details" : "Detail produk"}</p>
              <dl className="mt-3 divide-y divide-line border-y border-line">
                {specs.map(([k, v]) => <div key={k} className="grid grid-cols-3 gap-3 py-2.5"><dt className="font-sans text-[11px] font-bold uppercase tracking-[0.14em] text-mute">{k}</dt><dd className="col-span-2 font-sans text-[13px] text-ink/85">{v}</dd></div>)}
              </dl>
            </div>
          </div>
        </div>
      </section>

      <StepsStrip title={en ? "How it works" : "Cara kerjanya"} steps={steps.map((s, i) => ({ icon: stepIcons[i], text: s }))} />

      {related.length > 0 && (
        <Band tone="cream">
          <SectionHead eyebrow={en ? "Complete the order" : "Lengkapi pesanan"} title={fmt(t.shop.moreIn, { cat: catName })} action={{ href: cat ? `/belanja/kategori/${cat.slug}` : "/belanja/semua", label: t.common.viewAll }} />
          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">{related.map((p) => <ProductCard key={p.id} p={p} segment={segment} discountPct={account?.discount_pct} locale={locale} />)}</div>
        </Band>
      )}

      <Band>
        <div className="mx-auto max-w-3xl">
          <div className="text-center"><p className="eyebrow">{en ? "Good to know" : "Perlu diketahui"}</p><h2 className="mt-2 text-[2.2rem] sm:text-[3rem]">{en ? "Frequently asked questions" : "Pertanyaan umum"}</h2></div>
          <div className="mt-8 divide-y divide-line border-y border-line">
            {faq.map(([q, a], i) => (
              <details key={q} open={i === 0} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-display text-[18px] font-bold uppercase marker:content-none group-open:text-gold-ink">{q}<span className="font-sans text-xl font-light">+</span></summary>
                <p className="mt-3 font-sans text-[14px] leading-relaxed text-mute">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </Band>
      {cookWith.length > 0 && (
        <Band tone="parchment">
          <SectionHead eyebrow={en ? "Recipe bundles" : "Paket resep"} title={en ? "Cook with this" : "Masak dengan bahan ini"} action={{ href: "/resep", label: en ? "All recipes" : "Semua resep" }} />
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{cookWith.map((r) => <RecipeCard key={r.slug} recipe={r} locale={locale} total={recipeTotal(resolveRecipe(r, products), segment, account)} />)}</div>
        </Band>
      )}
      <MarqueeBand text={en ? "The chef's fishmonger" : "Pedagang ikan untuk dapur profesional"} />
    </>
  );
}
