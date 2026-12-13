import { requireAdmin } from "@/lib/auth";
import { expireIfDue } from "@/lib/expiry";
import { notFound } from "next/navigation";
import { getRepo } from "@/lib/data";
import { OrderAdmin } from "@/components/admin/OrderAdmin";
import { specLines } from "@/lib/specs";
import { TERMS_LABEL } from "@/lib/config";
import { syncPayment } from "@/lib/payments/service";
import { waApiEnabled } from "@/lib/notify/service";
import { RefundPanel } from "@/components/admin/RefundPanel";
import { itemLot } from "@/lib/lots";
import { LotSelect, TempInputs } from "@/components/admin/LotControls";
import { invoiceTrace } from "@/lib/trace";
import { can } from "@/lib/roles";

export default async function OrderAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin("orders");
  await expireIfDue("wait"); // unpaid orders past their deadline must not reach the buying list or the route
  const { id } = await params;
  const repo = await getRepo();
  const [order, settings] = await Promise.all([repo.getOrder(id), repo.getSettings()]);
  if (!order) notFound();
  // an open QR is checked with the gateway on every visit, in case a notification was missed
  for (const p of await repo.listPayments(id)) await syncPayment(p);
  const [fresh, payments, wa, claims] = await Promise.all([repo.getOrder(id), repo.listPayments(id), repo.listWa(id), repo.listClaims({ orderId: id, status: "open" })]);
  const account = order.account_id ? await repo.getAccount(order.account_id) : null;
  const terms = account ? `${TERMS_LABEL[account.payment_terms]}${account.allow_cod ? " · COD" : ""}${account.discount_pct ? ` · diskon ${account.discount_pct}%` : ""}` : undefined;
  const [rating, refunds, allClaims] = await Promise.all([repo.getRatingForOrder(order.id), repo.listRefunds({ orderId: id }), repo.listClaims({ orderId: id })]);
  // the restaurant's spec cards, shown under each line they apply to
  const specs = order.account_id ? specLines(await repo.listAccountSpecs(order.account_id), await repo.getProducts({ includeInactive: true })) : {};
  // refunds: shown once money was received (or given back); the suggestion is what is left to give back
  const o = fresh ?? order;
  const received = Math.max(payments.filter((p) => p.status === "paid").reduce((t, p) => t + (p.amount_paid ?? 0), 0), o.payment_status === "paid" || o.payment_status === "refund_due" ? o.total_final ?? o.total_est : 0, o.cod_collected ?? 0);
  const refunded = refunds.reduce((t, r) => t + r.amount, 0);
  const refundClaims = allClaims.filter((c) => c.status === "refund").map((c) => ({ id: c.id, amount: c.refund_amount }));
  const suggested = o.payment_status === "refund_due" ? received - refunded : refundClaims.reduce((t, c) => t + (c.amount ?? 0), 0) - refunded;
  const refundPanel = can(me.role, "payments") && (received > 0 || refunds.length > 0)
    ? <div className="mt-5"><RefundPanel orderId={o.id} refunds={refunds} due={o.payment_status === "refund_due"} suggested={Math.max(0, suggested)} claims={refundClaims} /></div>
    : null;
  // lots and temperatures: chosen at packing; the documents of the lots' suppliers, as on the invoice
  const [dayBuys, trace] = await Promise.all([repo.listPurchases({ date: o.delivery_date }), invoiceTrace(o, repo)]);
  const packing = can(me.role, "packing");
  const lotPanel = o.status === "cancelled" ? null : (
    <div className="card mt-5 p-5" data-lot-panel>
      <h2 className="text-lg text-ocean-900">Lot dan suhu</h2>
      <ul className="mt-2 divide-y divide-line text-sm">
        {o.items.map((i) => {
          const lot = itemLot(i, o.delivery_date, dayBuys);
          return (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span>{i.product_name} <span className="text-mute">{i.variant_label}</span></span>
              {lot.choices.length > 1 && packing ? <LotSelect orderId={o.id} itemId={i.id} value={i.lot_code ?? null} choices={lot.choices.map((c) => ({ code: c.lot_code!, note: c.supplier }))} label={`${i.product_name} ${i.variant_label}`} />
                : lot.code ? <span className="font-mono text-xs text-tide-700">{lot.code}</span> : <span className="text-xs text-mute">{lot.choices.length > 1 ? "lot belum dipilih" : "belum ada pembelian tercatat untuk tanggal kirim ini"}</span>}
            </li>
          );
        })}
      </ul>
      {packing ? <TempInputs orderId={o.id} packed={o.temp_packed ?? null} dispatch={o.temp_dispatch ?? null} /> : <p className="mt-2 text-sm text-mute">Suhu inti: dikemas {o.temp_packed ?? "—"} °C · berangkat {o.temp_dispatch ?? "—"} °C</p>}
      {trace.docs.length > 0 && <ul className="mt-3 space-y-0.5 text-xs">{trace.docs.map((d) => <li key={d.id}><a href={d.href} target="_blank" rel="noreferrer" className="text-gold-ink underline">{d.label}</a></li>)}</ul>}
      <p className="mt-2 text-xs text-mute">Lot terisi otomatis bila produk hanya punya satu lot pada tanggal kirim, paling lambat saat pesanan berangkat. Pilih lot bila ada beberapa.</p>
    </div>
  );
  return <><OrderAdmin role={me.role} order={o} settings={settings} accountTerms={terms} payments={payments} wa={wa} waApi={waApiEnabled()} claimsOpen={claims.length} rating={rating ? { stars: rating.stars, comment: rating.comment } : null} specs={specs} />{lotPanel}{refundPanel}</>;
}
