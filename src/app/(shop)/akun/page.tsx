import Link from "@/components/Link";
import { everyday } from "@/lib/campaigns";
import { LogOut, Store, MessageCircle } from "lucide-react";
import { getRepo } from "@/lib/data";
import { getCurrentAccount } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { fmt } from "@/lib/i18n/dict";
import { BusinessLogin } from "@/components/shop/BusinessLogin";
import { ReorderButton } from "@/components/shop/ReorderPanel";
import { businessLogoutAction } from "@/actions/shop";
import { addDays, formatDate, rupiah, waLink, jamRange, qtyUnit } from "@/lib/format";
import { specLine } from "@/lib/specs";
import { SourcingDesk } from "@/components/shop/SourcingDesk";
import { StatusBadge, PaymentBadge, Badge } from "@/components/ui";
import { StandingOrdersPanel } from "@/components/shop/StandingOrdersPanel";
import { availableDates } from "@/lib/pricing";
import { allowedPayments } from "@/lib/standing";
import { nowJakarta } from "@/lib/format";
import { getCurrentCustomer, otpChannel } from "@/lib/customer";
import { PushOptIn } from "@/components/shop/PushOptIn";
import { vapid } from "@/lib/notify/push";
import { customerLogoutAction } from "@/actions/customer";
import { CustomerLogin } from "@/components/shop/CustomerLogin";
import { AddressBook, DeleteAccount, ProfileCard } from "@/components/shop/HouseholdAccount";
import type { BusinessAccount, Order, Product } from "@/lib/types";
import { buildLedger, termsBlock, type Ledger } from "@/lib/receivables";
import { statementToken } from "@/lib/statementLink";
import { contractPrice } from "@/lib/pricing";
import { BoxPanel, type BoxPreset } from "@/components/shop/BoxPanel";
import type { Locale } from "@/lib/i18n";
import { NOINDEX } from "@/lib/seo";
import { publicSettings } from "@/lib/contact";

export const metadata = { title: "Akun", robots: NOINDEX };
export const dynamic = "force-dynamic";

function OrderList({ orders, t, locale }: { orders: Order[]; t: Awaited<ReturnType<typeof getT>>["t"]; locale: Locale }) {
  if (orders.length === 0) return <p className="text-sm text-mute">{t.account.noOrders} <Link href="/belanja" className="font-bold text-gold-ink">{t.common.shopNow}</Link>.</p>;
  return (
    <ul className="space-y-2">
      {orders.map((o) => (
        <li key={o.id} className="card flex items-center justify-between gap-3 p-4">
          <Link href={`/pesanan/${o.code}?hp=${o.phone}`} className="min-w-0 flex-1">
            <p className="font-bold text-ocean-950">{o.code} <span className="ml-1 text-xs font-normal text-mute">{formatDate(o.delivery_date, "short", locale)}</span></p>
            <p className="truncate text-xs text-mute">{o.items.map((i) => `${i.product_name} ${qtyUnit(i.qty_final ?? i.qty_ordered, i.unit, locale)}`).join(" · ")}</p>
            <div className="mt-1 flex gap-1"><StatusBadge status={o.status} /><PaymentBadge status={o.payment_status} />{o.has_catch_weight && !o.weighed_at && <Badge>{t.account.awaitingWeigh}</Badge>}</div>
          </Link>
          <div className="flex flex-col items-end gap-2"><p className="text-sm font-bold">{rupiah(o.total_final ?? o.total_est)}</p><ReorderButton order={o} label={t.shop.repeat} className="btn-secondary px-3 py-1.5 text-xs" /></div>
        </li>
      ))}
    </ul>
  );
}

/** The restaurant's tempo position: balance, what is due when, room left under the limit, agreed prices. */
function TermsCard({ account, ledger, blocked, products, locale }: { account: BusinessAccount; ledger: Ledger; blocked: string | null; products: Product[]; locale: Locale }) {
  const en = locale === "en";
  const agreed = products.flatMap((p) => p.variants.map((v) => ({ p, v, c: contractPrice(v, account) }))).filter((x) => x.c);
  if (account.payment_terms === "prepaid" && ledger.invoices.length === 0 && agreed.length === 0) return null;
  return (
    <section className="card space-y-4 p-5" aria-labelledby="tagihan">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="eyebrow">{en ? "Account statement" : "Tagihan tempo"}</p><h2 id="tagihan" className="mt-1 text-[1.7rem] leading-none">{rupiah(Math.max(0, ledger.balance))} <span className="font-sans text-sm font-normal text-mute">{en ? "outstanding" : "sisa tagihan"}</span></h2></div>
        <Link href={`/tagihan/${statementToken(account.id)}`} className="btn-secondary text-xs">{en ? "Statement and invoices" : "Rekening koran dan faktur"}</Link>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-mute">{en ? "Past due" : "Lewat jatuh tempo"}</dt><dd className={`font-bold ${ledger.overdue ? "text-gold-ink" : ""}`}>{rupiah(ledger.overdue)}</dd></div>
        <div><dt className="text-xs text-mute">{en ? "Not yet delivered" : "Belum dikirim"}</dt><dd className="font-bold">{rupiah(ledger.upcoming)}</dd></div>
        <div><dt className="text-xs text-mute">{en ? "Credit available" : "Sisa batas kredit"}</dt><dd className="font-bold">{ledger.available === null ? (en ? "No limit" : "Tanpa batas") : rupiah(ledger.available)}</dd></div>
        <div><dt className="text-xs text-mute">{en ? "Prepaid credit" : "Saldo kredit"}</dt><dd className="font-bold">{rupiah(ledger.credit)}</dd></div>
      </dl>
      {blocked && <p className="border-l-4 border-coral-500 bg-coral-50 px-3 py-2 text-sm">{blocked}</p>}
      {ledger.open.length > 0 && (
        <ul className="divide-y divide-line border-t border-line text-sm">
          {ledger.open.slice(0, 6).map((i) => (
            <li key={i.order.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><b>{i.order.code}</b> <span className="text-xs text-mute">{en ? "delivered" : "dikirim"} {formatDate(i.order.delivery_date, "short", locale)}</span></span>
              <span className={`text-xs ${i.days_past_due > 0 ? "font-semibold text-gold-ink" : "text-mute"}`}>{i.due_date ? `${en ? "due" : "jatuh tempo"} ${formatDate(i.due_date, "short", locale)}${i.days_past_due > 0 ? (en ? ` · ${i.days_past_due} days late` : ` · lewat ${i.days_past_due} hari`) : ""}` : ""}</span>
              <span className="font-semibold tabular-nums">{rupiah(i.remaining)}</span>
            </li>
          ))}
        </ul>
      )}
      {agreed.length > 0 && (
        <div className="border-t border-line pt-3 text-xs">
          <p className="font-semibold">{en ? "Your contract prices" : "Harga kontrak Anda"}</p>
          <p className="mt-1 text-mute">{agreed.map(({ p, v, c }) => `${p.name} ${v.label} ${rupiah(c!.price)}`).join(" · ")}</p>
        </div>
      )}
    </section>
  );
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ next?: string; dihapus?: string; langganan?: string }> }) {
  const repo = await getRepo();
  const [account, { t, locale }, sp] = await Promise.all([getCurrentAccount(), getT(), searchParams]);
  const settings = publicSettings(await repo.getSettings());
  const en = locale === "en";
  if (!account) {
    const customer = await getCurrentCustomer();
    if (!customer) {
      return (
        <div className="container-x max-w-lg space-y-5 py-10 md:py-16">
          <h1 className="text-[2.6rem] sm:text-[3.4rem]">{en ? "Your account" : "Akun Anda"}</h1>
          {sp.dihapus === "1" && <p className="bg-success-50 px-4 py-3 text-sm text-success-600">{en ? "Your account has been deleted." : "Akun Anda sudah dihapus."}</p>}
          {sp.langganan && <p className="bg-sand-100 px-4 py-3 text-sm">{en ? "Sign in with WhatsApp to start your weekly box." : "Masuk dengan WhatsApp untuk memulai kotak mingguan Anda."}</p>}
          <CustomerLogin next={sp.next ?? (sp.langganan && /^[a-z0-9_]{1,40}$/.test(sp.langganan) ? `/akun?langganan=${sp.langganan}#langganan` : undefined)} available={otpChannel() !== null} />
          <div className="pt-2"><p className="eyebrow">{en ? "Restaurants & caterers" : "Restoran dan katering"}</p><p className="mt-1 font-sans text-sm text-mute">{t.account.sub}</p></div>
          <BusinessLogin demoHint={repo.mode === "memory"} />
        </div>
      );
    }
    const [orders, addresses, areas, boxes, products, slots] = await Promise.all([repo.getOrdersByPhone(customer.phone, 20), repo.listAddresses(customer.id), repo.getAreas(), repo.listStandingOrders({ customerId: customer.id }), repo.getProducts().then(everyday), repo.getSlots()]);
    const boxRuns = (await Promise.all(boxes.map((b) => repo.listStandingRuns({ standingOrderId: b.id, limit: 4 })))).flat();
    // What a box can start from: the ready-made value boxes, then the customer's latest orders (the cart is added in the browser).
    const presets: BoxPreset[] = [
      // every household size of each value box (a box with sizes, like the trader's pick, offers each size)
      ...products.filter((p) => p.category_id === "c_paket" && p.is_active).flatMap((p) => { const vs = p.variants.filter((x) => x.is_active && !x.business_only); return vs.map((v) => ({ key: `box:${v.id}`, label: `${en && p.name_en ? p.name_en : p.name}${vs.length > 1 ? ` · ${(en && v.label_en ? v.label_en : v.label).split(",")[0]}` : ""}`, lines: [{ variant_id: v.id, qty: v.min_qty, prep_option_id: null }] })); }),
      ...orders.filter((o) => o.status !== "cancelled").slice(0, 2).map((o) => ({ key: `order:${o.code}`, label: `${en ? "My order of" : "Pesanan saya"} ${formatDate(o.delivery_date, "short", locale)}`, lines: o.items.map((i) => ({ variant_id: i.variant_id, qty: i.qty_ordered, prep_option_id: i.prep_option_id })) })),
    ];
    return (
      <div className="container-x max-w-4xl space-y-6 py-8 md:py-12">
        <div className="flex flex-wrap items-start justify-between gap-3 bg-ocean-950 p-6 text-white">
          <div><p className="eyebrow">{en ? "Your account" : "Akun Anda"}</p><h1 className="mt-1 text-[2.4rem]">{customer.name || (en ? "Welcome" : "Selamat datang")}</h1><p className="text-sm text-white/70">+{customer.phone} · {en ? "verified on WhatsApp" : "terverifikasi lewat WhatsApp"}</p></div>
          <form action={customerLogoutAction}><button className="btn text-sm text-white/80 ring-1 ring-white/20 hover:bg-white/10"><LogOut className="h-4 w-4" /> {t.account.logout}</button></form>
        </div>
        {orders[0] && <div className="card flex flex-wrap items-center justify-between gap-3 p-5"><div><p className="font-bold text-ocean-950">{fmt(t.account.reorderLike, { date: formatDate(orders[0].delivery_date, "short", locale) })}</p><p className="text-xs text-mute">{orders[0].items.map((i) => `${i.product_name} ${i.qty_ordered} ${i.unit}`).join(" · ")}</p></div><ReorderButton order={orders[0]} /></div>}
        <BoxPanel initial={boxes} runs={boxRuns} products={products} slots={slots.filter((s) => s.is_active && s.segment !== "business")} addresses={addresses} areas={areas}
          settings={{ closed_weekdays: settings.closed_weekdays, min_order_retail: settings.min_order_retail, min_order_business: settings.min_order_business, free_delivery_retail: settings.free_delivery_retail, free_delivery_business: settings.free_delivery_business, cutoff_time: settings.cutoff_time }}
          firstDate={availableDates(settings, nowJakarta())[0]} presets={presets} preselect={sp.langganan ?? null} phone={customer.phone} />
        {vapid() && <PushOptIn publicKey={vapid()!.publicKey} scope={null} />}
        <div className="grid gap-4 md:grid-cols-2">
          <AddressBook addresses={addresses} areas={areas} />
          <ProfileCard name={customer.name} marketing={customer.marketing_opt_in} />
        </div>
        <section>
          <h2 className="mb-3 font-bold text-ocean-950">{t.account.history}</h2>
          <OrderList orders={orders} t={t} locale={locale} />
        </section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {settings.whatsapp_number && <a href={waLink(settings.whatsapp_number, `${en ? "Hello" : "Halo"} ${settings.store_name}, ${en ? "this is" : "saya"} ${customer.name || `+${customer.phone}`}.`)} target="_blank" rel="noreferrer" className="btn-secondary"><MessageCircle className="h-4 w-4" /> {t.account.contactUs}</a>}
          <DeleteAccount />
        </div>
      </div>
    );
  }
  const [orders, slots, standing, products, receivables, specs, sourcing] = await Promise.all([repo.getOrdersForAccount(account.id, 10), repo.getSlots(), repo.listStandingOrders({ accountId: account.id }), repo.getProducts().then(everyday), repo.listReceivables({ accountId: account.id }), repo.listAccountSpecs(account.id), repo.listSourcingRequests({ accountId: account.id })]);
  const ledger = buildLedger(account, receivables.orders, receivables.payments, receivables.allocations);
  const blocked = account.payment_terms === "prepaid" ? null : termsBlock(ledger, account, settings, 0);
  const runs = (await Promise.all(standing.map((s) => repo.listStandingRuns({ standingOrderId: s.id, limit: 3 })))).flat();
  const businessSlots = slots.filter((s) => s.segment !== "retail");
  const firstDate = availableDates(settings, nowJakarta())[0];
  const presets = orders.slice(0, 5).map((o) => ({ label: `${o.code} · ${formatDate(o.delivery_date, "short", locale)}`, lines: o.items.map((i) => ({ variant_id: i.variant_id, qty: i.qty_ordered, prep_option_id: i.prep_option_id })) }));
  const slot = slots.find((s) => s.id === account.preferred_slot_id);
  return (
    <div className="container-x max-w-4xl space-y-6 py-8 md:py-12">
      <div className="bg-ocean-950 p-6 text-white">
        <div className="flex items-start justify-between gap-3">
          <div><p className="eyebrow"><Store className="mr-1 inline h-3 w-3" />{t.account.title}</p><h1 className="mt-1 text-[2.4rem]">{account.business_name}</h1><p className="text-sm text-white/70">{account.contact_name} · +{account.phone}</p></div>
          <form action={businessLogoutAction}><button className="btn text-sm text-white/80 ring-1 ring-white/20 hover:bg-white/10"><LogOut className="h-4 w-4" /> {t.account.logout}</button></form>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><dt className="text-white/50">{t.account.price}</dt><dd className="font-bold">{t.account.wholesale}{account.discount_pct ? ` −${account.discount_pct}%` : ""}</dd></div>
          <div><dt className="text-white/50">{t.account.payment}</dt><dd className="font-bold">{t.terms[account.payment_terms]}{account.allow_cod ? " · COD" : ""}</dd></div>
          <div><dt className="text-white/50">{t.account.favSlot}</dt><dd className="font-bold">{slot ? jamRange(slot.start_time, slot.end_time) : "—"}</dd></div>
          <div><dt className="text-white/50">{t.account.minOrder}</dt><dd className="font-bold">{rupiah(settings.min_order_business)}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-white/50">{t.account.kitchenAddress}: {account.address}</p>
      </div>
      {orders[0] && <div className="card flex flex-wrap items-center justify-between gap-3 p-5"><div><p className="font-bold text-ocean-950">{fmt(t.account.reorderLike, { date: formatDate(orders[0].delivery_date, "short", locale) })}</p><p className="text-xs text-mute">{orders[0].items.map((i) => `${i.product_name} ${i.qty_ordered} ${i.unit}`).join(" · ")}</p></div><ReorderButton order={orders[0]} /></div>}
      <TermsCard account={account} ledger={ledger} blocked={blocked} products={products} locale={locale} />
      {vapid() && <PushOptIn publicKey={vapid()!.publicKey} scope={null} />}
      {account.status === "approved" && <Link href="/akun/hadiah" className="card flex items-center justify-between gap-3 p-5" data-gift-link><span><b className="text-ocean-950">{en ? "Send a gift to many recipients" : "Kirim hadiah ke banyak penerima"}</b><span className="block text-xs text-mute">{en ? "Corporate gifts for Lebaran, Chinese New Year or year end: one list, a card for each recipient, one bill." : "Hadiah perusahaan untuk Lebaran, Imlek, atau akhir tahun: satu daftar, kartu ucapan untuk setiap penerima, dan satu tagihan."}</span></span><span className="text-gold-ink">→</span></Link>}
      {specs.length > 0 && (
        <section className="card p-5" data-my-specs>
          <p className="eyebrow">{en ? "Your kitchen's spec cards" : "Kartu spesifikasi dapur Anda"}</p>
          <ul className="mt-2 divide-y divide-line text-sm">
            {specs.map((sp) => { const p = products.find((x) => x.variants.some((v) => v.id === sp.variant_id)); const v = p?.variants.find((x) => x.id === sp.variant_id); return p && v ? <li key={sp.id} className="py-2"><b className="text-ocean-950">{en && p.name_en ? p.name_en : p.name}</b> <span className="text-mute">{en && v.label_en ? v.label_en : v.label}</span><span className="block text-xs">{specLine(sp, p)}</span></li> : null; })}
          </ul>
          <p className="mt-2 text-xs text-mute">{en ? "We cut and pack every order of these sizes this way. To change a card, message us." : "Setiap pesanan untuk ukuran ini kami siapkan dan kemas sesuai kartu ini. Untuk mengubah kartu, hubungi kami."}</p>
        </section>
      )}
      {account.status === "approved" && <SourcingDesk requests={sourcing.slice(0, 5)} locale={locale} minDate={addDays(nowJakarta().date, 1)} />}
      {account.status === "approved" && <StandingOrdersPanel closedDays={settings.closed_weekdays} initial={standing} runs={runs} products={products} slots={businessSlots} payments={allowedPayments(account)} account={account} firstDate={firstDate} presets={presets} />}
      <section>
        <h2 className="mb-3 font-bold text-ocean-950">{t.account.history}</h2>
        {orders.length === 0 ? <p className="text-sm text-mute">{t.account.noOrders} <Link href="/belanja" className="font-bold text-gold-ink">{t.common.shopNow}</Link>.</p> : (
          <ul className="space-y-2">
            {orders.map((o) => (
              <li key={o.id} className="card flex items-center justify-between gap-3 p-4">
                <Link href={`/pesanan/${o.code}?hp=${o.phone}`} className="min-w-0 flex-1">
                  <p className="font-bold text-ocean-950">{o.code} <span className="ml-1 text-xs font-normal text-mute">{formatDate(o.delivery_date, "short", locale)}</span></p>
                  <p className="truncate text-xs text-mute">{o.items.map((i) => `${i.product_name} ${qtyUnit(i.qty_final ?? i.qty_ordered, i.unit, locale)}`).join(" · ")}</p>
                  <div className="mt-1 flex gap-1"><StatusBadge status={o.status} /><PaymentBadge status={o.payment_status} />{o.has_catch_weight && !o.weighed_at && <Badge>{t.account.awaitingWeigh}</Badge>}</div>
                </Link>
                <div className="flex flex-col items-end gap-2"><p className="text-sm font-bold">{rupiah(o.total_final ?? o.total_est)}</p><ReorderButton order={o} label={t.shop.repeat} className="btn-secondary px-3 py-1.5 text-xs" /></div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {settings.whatsapp_number && <a href={waLink(settings.whatsapp_number, `${locale === "en" ? "Hello" : "Halo"} ${settings.store_name}, ${locale === "en" ? "this is" : "saya dari"} ${account.business_name}.`)} target="_blank" rel="noreferrer" className="btn-secondary"><MessageCircle className="h-4 w-4" /> {t.account.contactUs}</a>}
    </div>
  );
}
