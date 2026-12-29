// Rules test (no server, no browser): runs the shared TypeScript rules and the in-memory data layer directly.
// Covers what the browser suite cannot reach without waiting weeks: the weekly-box schedule, payment deadlines,
// automatic pause after two unpaid boxes, and the receivables ledger arithmetic.
// Run: npm run test:rules
const path = require("node:path");
const { createJiti } = require("jiti");
const jiti = createJiti(__filename, { alias: { "@": path.join(__dirname, "../src") } });

let fails = 0, oks = 0;
const check = (cond, name) => { if (cond) { oks++; console.log("ok: " + name); } else { fails++; console.log("FAIL: " + name); } };

(async () => {
  const S = await jiti.import("../src/lib/standing.ts");
  const R = await jiti.import("../src/lib/receivables.ts");
  const { memoryRepo: repo } = await jiti.import("../src/lib/data/memory.ts");
  const { addDays, nowJakarta } = await jiti.import("../src/lib/format.ts");
  const { availableDates } = await jiti.import("../src/lib/pricing.ts");

  // ---------- schedule ----------
  const thu = { weekdays: [4], every_weeks: 2, anchor_date: "2026-11-26" };
  check(S.onSchedule(thu, "2026-11-26") && !S.onSchedule(thu, "2026-12-03") && S.onSchedule(thu, "2026-12-10"), "two-weekly box: first delivery, not the week after, again two weeks later");
  check(!S.onSchedule(thu, "2026-11-12") && !S.onSchedule(thu, "2026-11-27"), "two-weekly box: nothing before its first delivery or on another weekday");
  check(S.onSchedule({ weekdays: [4], every_weeks: 1, anchor_date: "2026-11-26" }, "2026-12-03"), "weekly box: every week");
  check(JSON.stringify(S.upcomingDates(thu, "2026-11-24", 3)) === JSON.stringify(["2026-11-26", "2026-12-10", "2026-12-24"]), "upcoming dates of a two-weekly box are 14 days apart");
  check(JSON.stringify(S.upcomingDates({ weekdays: [1, 3, 5] }, "2026-11-24", 3)) === JSON.stringify(["2026-11-25", "2026-11-27", "2026-11-30"]), "restaurant standing orders keep their weekday schedule");

  // ---------- payment deadline of a box ----------
  const st = { cutoff_time: "20:00", payment_window_minutes: 120 };
  const at = (s) => Date.parse(s + "+07:00");
  check(S.boxPayBy("2026-11-26", st, at("2026-11-24T19:45:00")) === new Date(at("2026-11-25T20:00:00")).toISOString(), "box created two evenings before: pay by the cut-off on the evening before delivery");
  check(S.boxPayBy("2026-11-26", st, at("2026-11-25T19:45:00")) === new Date(at("2026-11-25T21:45:00")).toISOString(), "box created the evening before (catch-up): the usual two hours");
  check(S.boxPayBy("2026-11-26", st, at("2026-11-25T23:30:00")) === new Date(at("2026-11-26T00:00:00")).toISOString(), "never later than the start of the delivery day");

  // ---------- skipping an order that was already created ----------
  const o = { client_ref: "so:x:2026-11-26", segment: "retail", status: "new", payment_status: "unpaid", weighed_at: null, delivery_date: "2026-11-26" };
  check(S.boxSkippable(o, ["2026-11-26", "2026-11-27"]), "an unpaid box order can be skipped before the cut-off");
  check(!S.boxSkippable(o, ["2026-11-27"]) && !S.boxSkippable({ ...o, payment_status: "paid" }, ["2026-11-26"]) && !S.boxSkippable({ ...o, client_ref: "abc" }, ["2026-11-26"]) && !S.boxSkippable({ ...o, status: "packing" }, ["2026-11-26"]),
    "not after the cut-off, once paid or packed, or for an ordinary order");

  // ---------- a household box end to end on the demo data layer ----------
  await repo.updateSettings({ max_days_ahead: 60 }); // lets the test create several weeks of boxes at once
  const settings = await repo.getSettings();
  const [products, slots, areas] = await Promise.all([repo.getProducts(), repo.getSlots(), repo.getAreas()]);
  await repo.customerRequestCode("6281377770091", "h1");
  const login = await repo.customerLogin("6281377770091", "h1", "t1");
  const customerId = login.customerId;
  const addr = (await repo.saveAddress(customerId, { label: "Rumah", recipient: "Ibu Uji Kotak", address: "Jl. Uji Kotak No. 1, Jakarta Selatan", area_id: "a_selatan", maps_url: null, is_default: true })).data;
  const D1 = availableDates(settings, nowJakarta())[0];
  const input = { name: "Kotak uji", weekdays: [S.isoWeekday(D1)], every_weeks: 1, slot_id: "s_pagi", payment_method: "qris", lines: [{ variant_id: "v_box_keluarga", qty: 1, prep_option_id: null }], note: null, address_id: addr.id };
  const addresses = await repo.listAddresses(customerId);
  check(S.validateBox(input, addresses, products, slots, areas, settings) === null, "a value box on a saved address is a valid weekly box");
  check(/satu hari/.test(S.validateBox({ ...input, weekdays: [1, 4] }, addresses, products, slots, areas, settings) || ""), "a box has exactly one delivery day");
  check(/QRIS atau transfer/.test(S.validateBox({ ...input, payment_method: "cod" }, addresses, products, slots, areas, settings) || ""), "a box is paid by QRIS or transfer (no COD, no tempo)");
  check(/minimal pesanan/.test(S.validateBox({ ...input, lines: [{ variant_id: "v_kecap_520", qty: 1, prep_option_id: null }] }, addresses, products, slots, areas, settings) || ""), "a box below the household minimum order is refused");
  check(/alamat/.test(S.validateBox({ ...input, address_id: "nope" }, addresses, products, slots, areas, settings) || ""), "a box needs one of the customer's own saved addresses");
  const bizOnly = products.flatMap((p) => p.variants).find((v) => v.business_only);
  if (bizOnly) check(/tidak tersedia/.test(S.validateBox({ ...input, lines: [{ variant_id: bizOnly.id, qty: bizOnly.min_qty, prep_option_id: null }] }, addresses, products, slots, areas, settings) || ""), "restaurant-only sizes cannot go into a household box");

  const box = (await repo.saveBox(customerId, { ...input, anchor_date: D1 })).data;
  const mine = (out, date) => out.find((r) => r.standing_order_id === box.id && r.date === date);
  let out = await S.runStandingOrders(repo, D1);
  const first = mine(out, D1);
  check(first && first.status === "placed", "catch-up: a box due on the run's own date is placed");
  const o1 = await repo.getOrder(first.order_id);
  check(o1.segment === "retail" && o1.customer_name === "Ibu Uji Kotak" && o1.phone === "6281377770091" && o1.client_ref === `so:${box.id}:${D1}`, "the order goes to the saved address under the verified number, at household prices");
  check(o1.pay_by === S.boxPayBy(D1, settings, Date.parse(o1.created_at)) || Math.abs(Date.parse(o1.pay_by) - Date.parse(S.boxPayBy(D1, settings))) < 5000, "its payment deadline follows the box rule, not the two-hour checkout window");
  out = await S.runStandingOrders(repo, D1);
  check(mine(out, D1).status === "already" && (await repo.listOrders({ q: "Ibu Uji Kotak" })).length === 1, "a second run never creates a second order");
  // two-day lead: the evening run for day D also prepares household boxes for D+1
  const D2 = addDays(D1, 7);
  out = await S.runStandingOrders(repo, addDays(D2, -1));
  const second = mine(out, D2);
  check(second && second.status === "placed", "the run for the day before also prepares the box (customer gets a day to pay)");
  const bahari = out.filter((r) => r.account_name === "Seafood Bahari Gading");
  check(bahari.every((r) => r.date === addDays(D2, -1)), "restaurant standing orders are still prepared for the run's own date only");

  // both boxes are left unpaid and cancelled automatically -> the box pauses itself instead of holding stock every week
  for (const id of [first.order_id, second.order_id]) await repo.setOrderPayBy(id, new Date(Date.now() - 60_000).toISOString());
  check((await repo.expireUnpaidOrders()) === 2, "both unpaid boxes are cancelled at their deadline");
  const D3 = addDays(D1, 14);
  out = await S.runStandingOrders(repo, D3);
  let b = (await repo.listStandingOrders({ customerId }))[0];
  check(mine(out, D3).status === "failed" && /Dijeda otomatis/.test(mine(out, D3).error) && b.status === "paused" && b.paused_reason === "unpaid", "after two unpaid boxes in a row the box is paused, with the reason recorded");
  await repo.setStandingOrderStatus(box.id, "active");
  b = (await repo.listStandingOrders({ customerId }))[0];
  check(b.status === "active" && b.paused_reason === null, "the customer can resume; the reason is cleared");
  out = await S.runStandingOrders(repo, D3);
  check(mine(out, D3).status === "placed", "after resuming, the next box is placed again (old unpaid boxes no longer count)");
  // a week the customer skipped on the order page does not count as unpaid
  await repo.updateOrderStatus(mine(out, D3).order_id, "cancelled", "Dilewati pelanggan (kotak mingguan)");
  const D4 = addDays(D1, 21);
  out = await S.runStandingOrders(repo, D4);
  await repo.setOrderPayBy(mine(out, D4).order_id, new Date(Date.now() - 60_000).toISOString());
  await repo.expireUnpaidOrders();
  out = await S.runStandingOrders(repo, addDays(D1, 28));
  check(mine(out, addDays(D1, 28)).status === "placed", "a skipped week followed by one unpaid week does not pause the box");
  // skip dates chosen in advance
  await repo.setStandingSkip(box.id, addDays(D1, 35), true);
  out = await S.runStandingOrders(repo, addDays(D1, 35));
  check(mine(out, addDays(D1, 35)).status === "skipped", "a week skipped in advance creates no order");
  // the address disappears -> paused with a reason, no failed run every week
  await repo.deleteAddress(customerId, addr.id);
  out = await S.runStandingOrders(repo, addDays(D1, 42));
  b = (await repo.listStandingOrders({ customerId }))[0];
  check(mine(out, addDays(D1, 42)).status === "failed" && b.status === "paused" && b.paused_reason === "address", "a box whose address was removed is paused with the reason");
  await repo.deleteCustomer(customerId);
  check((await repo.listStandingOrders({ customerId })).length === 0, "deleting the account removes its boxes");

  // ---------- receivables ledger ----------
  const today = "2026-11-24";
  const inv = (id, code, delivery, due, total, status = "unpaid") => ({ id, code, account_id: "acc", payment_method: "terms", status: "completed", payment_status: status, delivery_date: delivery, due_date: due, total_final: total, total_est: total, history: [], items: [] });
  const orders = [inv("o1", "A", "2026-11-01", "2026-11-04", 1000000), inv("o2", "B", "2026-11-18", "2026-11-21", 400000), inv("o3", "C", "2026-11-26", "2026-11-29", 300000)];
  const payments = [{ id: "p1", account_id: "acc", amount: 600000, paid_on: "2026-11-10", method: "transfer", reference: "", note: "", created_at: "2026-11-10T03:00:00Z" }];
  const allocations = [{ id: "a1", payment_id: "p1", order_id: "o1", amount: 600000, created_at: "2026-11-10T03:00:00Z" }];
  const l = R.buildLedger({ id: "acc", credit_limit: 1500000 }, orders, payments, allocations, today);
  check(l.outstanding === 1100000 && l.upcoming === 300000 && l.overdue === 800000 && l.credit === 0 && l.available === 400000, "ledger: outstanding, not-yet-delivered, overdue and credit left");
  check(l.aging.d15_30 === 400000 && l.aging.d1_7 === 400000 && l.aging.current === 0, "ledger: ageing by days past due (undelivered orders are not aged)");
  check(/jatuh tempo 04\/11\/2026/.test(R.termsBlock(l, { credit_limit: 1500000 }, { terms_grace_days: 3 }, 0, today) || ""), "tempo is refused for an invoice past the grace days");
  const ok = R.buildLedger({ id: "acc", credit_limit: 1500000 }, [orders[2]], [], [], today);
  check(R.termsBlock(ok, { credit_limit: 1500000 }, { terms_grace_days: 3 }, 1200000, today) === null && /sisa Rp1\.200\.000/.test(R.termsBlock(ok, { credit_limit: 1500000 }, { terms_grace_days: 3 }, 1200001, today) || ""), "tempo is refused only when the order passes the credit limit");
  const stm = R.buildStatement(l, "2026-11-05", today);
  check(stm.opening === 1000000 && stm.invoiced === 400000 && stm.received === 600000 && stm.closing === 800000, "statement: opening + invoices - payments = closing");

  // ---------- customer retention ----------
  const T = await jiti.import("../src/lib/retention.ts");
  const fact = (phone, date, total, extra = {}) => ({ code: "X", segment: "retail", account_id: null, phone, customer_name: "Ibu " + phone.slice(-2), delivery_date: date, total, ...extra });
  const facts = [
    fact("6281300000001", "2026-09-01", 200000), fact("6281300000001", "2026-09-15", 300000), fact("6281300000001", "2026-09-15", 100000), fact("6281300000001", "2026-09-29", 250000), // every two weeks, then silent
    fact("6281300000002", "2026-10-01", 180000), // once, long ago
    fact("6281300000003", "2026-10-20", 150000), fact("6281300000003", "2026-11-20", 150000), // came back, but after 31 days
    fact("6281300000004", "2026-11-18", 220000), // new: too early to judge
    fact("6281200000001", "2026-11-10", 2000000, { segment: "business", account_id: "ba_x", customer_name: "Resto X" }), fact("6281200000001", "2026-11-12", 1800000, { segment: "business", account_id: "ba_x", customer_name: "Resto X" }),
  ];
  const ret = T.buildRetention(facts, "2026-11-24");
  check(ret.customers === 5 && ret.bySegment.retail.customers === 4 && ret.bySegment.business.customers === 1, "retention: households by phone, restaurants by account");
  check(ret.eligible30 === 3 && ret.returned30 === 1, "repeat within 30 days counts only customers whose first order is old enough to judge (1 of 3)");
  check(ret.repeatCustomers === 3 && ret.bySegment.retail.medianGap === 14 && ret.bySegment.retail.aov === Math.round(1550000 / 8), "two orders for the same day are one visit; median gap and average order value");
  const sep = ret.cohorts.find((c) => c.month === "2026-09"), oct = ret.cohorts.find((c) => c.month === "2026-10");
  check(sep.customers === 1 && sep.returned30 === 1 && oct.customers === 2 && oct.returned === 1 && oct.returned30 === 0, "cohorts by first-order month: came back at all, and within 30 days");
  const quietKeys = ret.quiet.map((c) => c.phone);
  check(JSON.stringify(quietKeys) === JSON.stringify(["6281200000001", "6281300000001", "6281300000002"]), "quiet list: the restaurant after a week, the fortnightly household after a month, the one-time buyer; biggest spender first");
  check(!quietKeys.includes("6281300000003") && !quietKeys.includes("6281300000004") && ret.quiet.find((c) => c.phone === "6281300000001").threshold === 28, "recent customers are not quiet; the threshold stretches to twice a customer's usual gap");

  // ---------- ratings on the demo data layer ----------
  await repo.customerRequestCode("6281377770092", "h2");
  const rated = (await repo.placeOrder({ lines: [{ product_id: "p_salmon", variant_id: "v_salmon", qty: 3, prep_option_id: null }, { product_id: "p_dada", variant_id: "v_dada", qty: 2, prep_option_id: null }], customer_name: "Ibu Nilai", phone: "081377770093", address: "Jl. Uji Nilai 3", area_id: "a_selatan", delivery_date: availableDates(await repo.getSettings(), nowJakarta())[0], slot_id: "s_pagi", payment_method: "qris" }, null)).data;
  const lineOf = (pid) => rated.items.find((i) => i.product_id === pid).id;
  check(/setelah pesanan diterima/.test((await repo.createRating(rated.code, rated.phone, { stars: 5, comment: "", items: [] }, 14)).error || ""), "an order cannot be rated before it is delivered");
  await repo.markDelivered(rated.id, "Diterima", null);
  check(/tidak ditemukan/.test((await repo.createRating(rated.code, "081300000000", { stars: 5, comment: "", items: [] }, 14)).error || ""), "only the customer who placed the order can rate it");
  check(/tidak valid/.test((await repo.createRating(rated.code, rated.phone, { stars: 4, comment: "", items: [{ item_id: "nope", stars: 5 }] }, 14)).error || ""), "stars for a product that is not in the order are refused");
  const okRating = await repo.createRating(rated.code, rated.phone, { stars: 4, comment: "Segar", items: [{ item_id: lineOf("p_salmon"), stars: 5 }, { item_id: lineOf("p_dada"), stars: 2 }] }, 14);
  const summary = await repo.productRatings();
  check(okRating.ok && summary.p_salmon.average === 5 && summary.p_salmon.count === 1 && summary.p_dada.average === 2, "a rating is stored with stars per product");
  check(/sudah Anda nilai/.test((await repo.createRating(rated.code, rated.phone, { stars: 1, comment: "", items: [] }, 14)).error || ""), "one rating per order");
  check((await repo.getRatingForOrder(rated.id)).stars === 4 && (await repo.listRatings({ limit: 5 }))[0].order_code === rated.code, "the rating is found by order and listed with the order code");

  // ---------- gift orders on the demo data layer ----------
  const giftDate = availableDates(await repo.getSettings(), nowJakarta())[0];
  const giftInput = { lines: [{ product_id: "p_salmon", variant_id: "v_salmon", qty: 3, prep_option_id: null }], customer_name: "Ibu Penerima", phone: "081377770094", address: "Jl. Uji Hadiah 4, Jakarta Selatan", area_id: "a_selatan", delivery_date: giftDate, slot_id: "s_pagi", payment_method: "qris" };
  const g1 = await repo.placeOrder({ ...giftInput, gift: { recipient_phone: "0813 1111 6666", message: "Selamat ulang tahun, Bu!", from: "Rina" } }, null);
  check(g1.ok && g1.data.recipient_phone === "6281311116666" && g1.data.gift_message === "Selamat ulang tahun, Bu!" && g1.data.gift_from === "Rina" && g1.data.phone === "6281377770094", "a gift keeps the buyer's number for updates, the recipient's for the courier, and the card");
  check(/penerima hadiah tidak valid/.test((await repo.placeOrder({ ...giftInput, gift: { recipient_phone: "12", message: "", from: "" } }, null)).error || ""), "a gift needs a valid recipient number");
  const bahariAcc = (await repo.listAccounts()).find((a) => a.id === "ba_bahari");
  check(/Hadiah dibayar oleh pengirim/.test((await repo.placeOrder({ ...giftInput, lines: [{ product_id: "p_salmon", variant_id: "v_salmon", qty: 10, prep_option_id: null }], slot_id: "s_dapur", payment_method: "cod", gift: { recipient_phone: "081311117777", message: "", from: "" } }, bahariAcc)).error || ""), "a gift is never cash on delivery");
  const Tm = await jiti.import("../src/lib/notify/templates.ts");
  const settingsNow = await repo.getSettings();
  check(Tm.buildParams("received", g1.data, { settings: settingsNow, gatewayQris: false })[0] === "Rina" && Tm.buildParams("delivered", { ...g1.data, gift_from: null }, { settings: settingsNow, gatewayQris: false })[0] === "Bapak/Ibu" && Tm.buildParams("received", { ...g1.data, gift_message: null }, { settings: settingsNow, gatewayQris: false })[0] === "Ibu Penerima", "WhatsApp greets the buyer of a gift (sender's name, or a polite form), not the recipient");
  const facts2 = await repo.listOrderFacts(giftDate);
  check(facts2.find((f) => f.phone === "6281377770094").customer_name === "Rina", "retention names a gift's buyer, not its recipient");

  // ---------- trader's-pick box ----------
  const pick = (await repo.getProducts()).find((p) => p.curated);
  check(pick && pick.slug === "kotak-pilihan-pedagang" && pick.variants.length === 2 && pick.category_id === "c_paket", "the trader's-pick box is a value box with two sizes");
  check((await repo.setWeeklyContents("p_salmon", "x", null)).ok === false, "weekly contents can only be set on a trader's-pick box");
  await repo.setWeeklyContents(pick.id, "Kakap merah 1 ekor, udang windu 500 g", "Red snapper, tiger prawns 500 g");
  const pick2 = (await repo.getProducts()).find((p) => p.id === pick.id);
  check(pick2.weekly_contents === "Kakap merah 1 ekor, udang windu 500 g" && pick2.weekly_contents_en === "Red snapper, tiger prawns 500 g" && Boolean(pick2.weekly_contents_at), "this week's contents are stored with the time they were set");


  // ---------- seasonal pre-orders ----------
  const C = await jiti.import("../src/lib/campaigns.ts");
  const nowJ = nowJakarta();
  const cTest = { opens_on: "2026-12-01", order_by: "2026-12-27", deliver_from: "2026-12-30", deliver_to: "2026-12-31" };
  check(C.campaignState(cTest, { date: "2026-11-30", minutesOfDay: 600 }, "20:00") === "upcoming" && C.campaignState(cTest, { date: "2026-12-27", minutesOfDay: 1199 }, "20:00") === "open"
    && C.campaignState(cTest, { date: "2026-12-27", minutesOfDay: 1200 }, "20:00") === "closed" && C.campaignState(cTest, { date: "2027-01-01", minutesOfDay: 0 }, "20:00") === "over", "a pre-order opens on its day, closes at the cut-off on its last order day, and is over after its last delivery");
  check(C.dayRange("2026-12-30", "2026-12-31") === "30–31 Des" && C.dayRange("2026-12-31", "2027-01-02").includes("–") && C.dayRange("2027-02-06", "2027-02-06") === "6 Feb", "delivery days read as a short range");
  check(JSON.stringify(C.campaignDates({ ...cTest, is_active: true }, { cutoff_time: "20:00" }, { date: "2026-12-20", minutesOfDay: 600 })) === JSON.stringify(["2026-12-30", "2026-12-31"]), "a pre-order's delivery days lie beyond the usual six days ahead");
  check(/sebelum hari pengiriman pertama/.test(C.campaignError({ slug: "x-1", name: "Uji", ...cTest, order_by: "2026-12-30" }) || "") && /14 hari/.test(C.campaignError({ slug: "x-1", name: "Uji", ...cTest, deliver_to: "2027-01-20" }) || "") && C.campaignError({ slug: "x-1", name: "Uji", ...cTest }) === null, "a campaign closes before its deliveries start and delivers within two weeks");
  const camp = await repo.saveCampaign({ slug: "uji-musim", name: "Uji Musim", name_en: null, intro: "", intro_en: null, image_url: null, is_active: true,
    opens_on: addDays(nowJ.date, -1), order_by: addDays(nowJ.date, 3), deliver_from: addDays(nowJ.date, 10), deliver_to: addDays(nowJ.date, 12) });
  check(camp.ok && (await repo.saveCampaign({ ...camp.data, id: undefined })).error === "Alamat halaman ini sudah dipakai pre-order lain.", "each campaign has its own page address");
  const allP = await repo.getProducts({ includeInactive: true, includeCost: true });
  const udang = allP.find((p) => p.id === "p_ty_udang"), bakar = allP.find((p) => p.id === "p_ty_bakar");
  const strip = ({ variants, prep_options, ...rest }) => rest;
  await repo.upsertProduct({ ...strip(udang), campaign_id: camp.data.id });
  await repo.upsertProduct({ ...strip(bakar), campaign_id: camp.data.id });
  check((await repo.upsertProduct({ ...strip(udang), campaign_id: camp.data.id, is_catch_weight: true })).ok === false, "a pre-order product cannot be sold by weight");
  check(!C.everyday(await repo.getProducts()).some((p) => p.campaign_id), "pre-order products stay off the everyday shelves");
  const preDay = addDays(nowJ.date, 11);
  const preInput = { customer_name: "Ibu Musim", phone: "081377770095", address: "Jl. Uji Musim 5", area_id: "a_selatan", delivery_date: preDay, slot_id: "s_sore", payment_method: "qris", lines: [{ product_id: "p_ty_udang", variant_id: "v_ty_udang", qty: 2, prep_option_id: null }] };
  const stockBefore = udang.variants[0].stock_qty;
  const pre1 = await repo.placeOrder(preInput, null);
  check(pre1.ok && pre1.data.campaign_id === camp.data.id && pre1.data.delivery_date === preDay && pre1.data.pay_by && pre1.data.total_final !== null, "a pre-order is placed for a campaign day, with a known total and a payment deadline");
  check((await repo.getProducts()).find((p) => p.id === "p_ty_udang").variants[0].stock_qty === stockBefore - 2, "a pre-order takes from the limited quantity");
  check(/dikirim tanggal/.test((await repo.placeOrder({ ...preInput, delivery_date: availableDates(await repo.getSettings(), nowJ)[0] }, null)).error || ""), "a pre-order cannot be delivered outside its campaign days");
  await repo.updateSettings({ max_days_ahead: 6 }); // the box section above widened it
  const everydayFar = (await repo.placeOrder({ ...preInput, lines: [{ product_id: "p_kakap", variant_id: "v_kakap_l", qty: 3, prep_option_id: null }] }, null)).error || "";
  check(/Tanggal pengiriman tidak tersedia/.test(everydayFar), "an everyday order cannot use a campaign's far-off day" + (/Tanggal/.test(everydayFar) ? "" : ` (${everydayFar})`));
  check(/tidak dapat digabung/.test((await repo.placeOrder({ ...preInput, lines: [...preInput.lines, { product_id: "p_kakap", variant_id: "v_kakap_l", qty: 2, prep_option_id: null }] }, null)).error || ""), "a paid-in-advance pre-order cannot include weighed fish");
  check(/\(COD\) tidak tersedia/.test((await repo.placeOrder({ ...preInput, slot_id: "s_dapur", payment_method: "cod", lines: [{ product_id: "p_ty_bakar", variant_id: "v_ty_bakar_s", qty: 2, prep_option_id: null }] }, bahariAcc)).error || ""), "a pre-order is never cash on delivery");
  const preTerms = await repo.placeOrder({ ...preInput, customer_name: "Seafood Bahari Gading", slot_id: "s_dapur", payment_method: "terms", lines: [{ product_id: "p_ty_bakar", variant_id: "v_ty_bakar_s", qty: 2, prep_option_id: null }, { product_id: "p_kakap", variant_id: "v_kakap_l", qty: 3, prep_option_id: null }] }, bahariAcc);
  check(preTerms.ok && preTerms.data.campaign_id === camp.data.id, "a restaurant on tempo may add weighed fish to its pre-order");
  const camp2 = await repo.saveCampaign({ ...camp.data, id: undefined, slug: "uji-musim-2", name: "Uji Musim Dua" });
  await repo.upsertProduct({ ...strip(bakar), campaign_id: camp2.data.id });
  check(/satu pre-order musiman/.test((await repo.placeOrder({ ...preInput, lines: [...preInput.lines, { product_id: "p_ty_bakar", variant_id: "v_ty_bakar_s", qty: 1, prep_option_id: null }] }, null)).error || ""), "one order holds one campaign");
  await repo.saveCampaign({ ...camp2.data, is_active: false });
  check(/belum dibuka/.test((await repo.placeOrder({ ...preInput, lines: [{ product_id: "p_ty_bakar", variant_id: "v_ty_bakar_s", qty: 1, prep_option_id: null }] }, null)).error || ""), "a switched-off campaign takes no orders");
  await repo.saveCampaign({ ...camp2.data, is_active: true, opens_on: addDays(nowJ.date, -5), order_by: addDays(nowJ.date, -1) });
  check(/sudah ditutup/.test((await repo.placeOrder({ ...preInput, lines: [{ product_id: "p_ty_bakar", variant_id: "v_ty_bakar_s", qty: 1, prep_option_id: null }] }, null)).error || ""), "a closed campaign takes no orders");
  await repo.setPaymentStatus(pre1.data.id, "paid");
  await repo.placeOrder({ ...preInput, phone: "081377770096", delivery_date: addDays(nowJ.date, 12), lines: [{ product_id: "p_ty_udang", variant_id: "v_ty_udang", qty: 1, prep_option_id: null }] }, null);
  const sum = C.campaignSummary(await repo.listOrders({ campaignId: camp.data.id }), new Set(["p_ty_udang", "p_ty_bakar"]));
  const row = sum.plan.find((r) => r.variant_id === "v_ty_udang");
  check(sum.orders === 3 && row.byDate[preDay].paid === 2 && row.byDate[addDays(nowJ.date, 12)].unpaid === 1 && sum.plan.find((r) => r.variant_id === "v_ty_bakar_s").paid === 2, "the buying plan splits paid (and tempo) quantities from unpaid ones, per delivery day");


  // ---------- virtual accounts, refunds, tax details, quotations ----------
  const Sa = await jiti.import("../src/lib/sales.ts");
  check(Sa.formatNpwp("012345678901000") === "01.234.567.8-901.000" && Sa.formatNpwp("0123 4567 8901 2345") === "0123 4567 8901 2345" && Sa.npwpError("12.345") === "NPWP harus 15 atau 16 angka." && Sa.npwpError("") === null, "NPWP: 15 or 16 digits, printed in its usual format");
  check(Sa.quoteState({ status: "sent", valid_until: "2026-12-01" }, "2026-12-02") === "expired" && Sa.quoteState({ status: "sent", valid_until: "2026-12-01" }, "2026-12-01") === "sent", "a sent quotation expires after its acceptance day");
  const vaDay = availableDates(await repo.getSettings(), nowJakarta())[0];
  const vaOrder = (await repo.placeOrder({ lines: [{ product_id: "p_dada", variant_id: "v_dada", qty: 4, prep_option_id: null }], customer_name: "Ibu VA", phone: "081377770097", address: "Jl. Uji VA", area_id: "a_selatan", delivery_date: vaDay, slot_id: "s_pagi", payment_method: "transfer" }, null)).data;
  await repo.createPayment({ id: "VA-T1", order_id: vaOrder.id, account_id: null, provider: "mock", method: "va", amount: vaOrder.total_final, qr_string: null, qr_url: null, va_bank: "bca", va_number: "8808000000000001", expires_at: new Date(Date.now() + 3600e3).toISOString() });
  check(await repo.recordGatewayPayment("VA-T1", "paid", vaOrder.total_final, {}) === "paid" && (await repo.getOrder(vaOrder.id)).history.at(-1).note === "Virtual account otomatis", "a virtual-account transfer pays the order");
  const vaAcc = (await repo.listAccounts()).find((a) => a.payment_terms !== "prepaid" && a.status === "approved");
  const before = (await repo.listReceivables({ accountId: vaAcc.id })).payments.length;
  await repo.createPayment({ id: "VA-T2", order_id: null, account_id: vaAcc.id, provider: "mock", method: "va", amount: 250000, qr_string: null, qr_url: null, va_bank: "bni", va_number: "9888000000000002", expires_at: new Date(Date.now() + 3600e3).toISOString() });
  const vaOut = await repo.recordGatewayPayment("VA-T2", "paid", 250000, {});
  const accPays = (await repo.listReceivables({ accountId: vaAcc.id })).payments;
  check(vaOut === "paid" && accPays.length === before + 1 && accPays.some((p) => p.method === "va" && p.amount === 250000 && p.reference === "VA-T2") && await repo.recordGatewayPayment("VA-T2", "paid", 250000, {}) === "noop", "a restaurant's virtual-account payment is recorded once against its invoices");
  await repo.updateOrderStatus(vaOrder.id, "cancelled", "uji");
  check((await repo.getOrder(vaOrder.id)).payment_status === "refund_due", "a paid order that is cancelled waits for a refund");
  check(/melebihi dana/.test((await repo.recordRefund(vaOrder.id, { amount: vaOrder.total_final + 1, refunded_on: nowJakarta().date, method: "transfer", reference: "", proof: null, note: "", claim_id: null })).error || ""), "a refund cannot exceed what was received");
  check(/1 pesanan menunggu pengembalian dana: /.test((await (await jiti.import("../src/lib/brief.ts")).buildBrief(repo, vaDay)).text), "the brief lists orders waiting for a refund");
  const rf = await repo.recordRefund(vaOrder.id, { amount: vaOrder.total_final, refunded_on: nowJakarta().date, method: "transfer", reference: "BCA 9", proof: "data:image/jpeg;base64,AAAA", note: "", claim_id: null });
  check(rf.ok && (await repo.getOrder(vaOrder.id)).payment_status === "void" && (await repo.listRefunds({ orderId: vaOrder.id }))[0].order_code === vaOrder.code, "recording the refund closes the order and lists it with its code");
  const qToday = nowJakarta().date;
  const qBase = { account_id: null, business_name: "Hotel Uji Rules", contact_name: "Bu Rules", phone: "0813 7777 0098", address: "Jl. Uji", business_type: "Katering", npwp: "01.234.567.8-901.000", tax_name: "PT Uji", tax_address: null, lines: [{ variant_id: "v_salmon", price: 87000, note: "" }], valid_until: addDays(qToday, 7), price_from: qToday, price_to: null, note: "" };
  check(/sebelum hari ini/.test((await repo.saveQuote({ ...qBase, valid_until: addDays(qToday, -1) })).error || "") && /dua kali/.test((await repo.saveQuote({ ...qBase, lines: [...qBase.lines, ...qBase.lines] })).error || ""), "a quotation needs a future acceptance day and one line per size");
  const qt = (await repo.saveQuote(qBase)).data;
  check(qt.status === "draft" && /^PN-\d{4}-[A-Z0-9]{4}$/.test(qt.code) && qt.npwp === "012345678901000" && qt.phone === "6281377770098", "a new quotation is a draft with its own number");
  check(/tidak berlaku lagi/.test((await repo.acceptQuote(qt.id, "Bu Rules")).error || ""), "a draft cannot be accepted");
  await repo.setQuoteStatus(qt.id, "sent");
  const accId = (await repo.acceptQuote(qt.id, "Bu Rules")).data;
  const newAcc = await repo.getAccount(accId);
  check(newAcc.status === "pending" && newAcc.npwp === "012345678901000" && (await repo.listContractPrices(accId)).some((c) => c.variant_id === "v_salmon" && c.price === 87000 && c.starts_on === qToday), "accepting gives a prospect a pending account with the quoted contract prices");
  check((await repo.saveQuote({ ...qBase, id: qt.id })).error === "Penawaran yang sudah diterima tidak dapat diubah." && /sudah diterima/.test((await repo.acceptQuote(qt.id, "Bu Rules")).error || ""), "an accepted quotation cannot be changed or accepted twice");


  // ---------- daily prices and the price card ----------
  const Dp = await jiti.import("../src/lib/dailyPrice.ts");
  const Pc = await jiti.import("../src/lib/priceCard.ts");
  const dpToday = nowJakarta().date;
  const buy = (date, product_id, qty, total_cost, unit = "kg", kind = "purchase") => ({ id: Math.random().toString(36), delivery_date: date, product_id, kind, qty, unit, total_cost, supplier: "", note: "", created_at: "" });
  const kakap = { id: "p_k", name: "Kakap", category_id: "c_ikan", is_active: true, available_today: true, storage_class: "chilled", is_catch_weight: true, sort: 1, campaign_id: null,
    variants: [{ id: "v_l", unit: "kg", cost: 78000, price_retail: 115000, price_business: 92000, business_only: false, is_active: true, sort: 1, label: "1–2 kg" }, { id: "v_s", unit: "kg", cost: 68000, price_retail: 98000, price_business: 80000, business_only: false, is_active: true, sort: 2, label: "500–800 g" }] };
  const pcs = Dp.purchaseCosts([buy(dpToday, "p_k", 14, 1218000), buy(addDays(dpToday, -2), "p_k", 10, 820000), buy(dpToday, "p_k", 3, 0, "kg", "waste"), buy(addDays(dpToday, -9), "p_k", 5, 1000000)], dpToday);
  const pk = pcs.get("p_k|kg");
  check(pk.latest.perUnit === 87000 && pk.latest.date === dpToday && Math.round(pk.recent.perUnit) === 84917 && pk.recent.days === 2, "the morning's cost per kg, and the 7-day average, from purchases only (waste and older days left out)");
  const sl = Dp.sizeCost(kakap, kakap.variants[0], pcs, dpToday), ss = Dp.sizeCost(kakap, kakap.variants[1], pcs, dpToday);
  check(sl.cost === 92959 && ss.cost === 81041 && sl.source === "today" && Math.round((sl.cost * 14 * 0 + sl.cost + ss.cost) / 2) === 87000, "the morning's average is spread across sizes in the proportion of their stored costs");
  check(Dp.sizeCost(kakap, kakap.variants[0], new Map(), dpToday).source === "stored", "without purchases the stored cost is used");
  check(Dp.suggestPrice(92959, 20) === 117000 && Dp.suggestPrice(92959, 12) === 106000 && Dp.suggestPrice(0, 20) === 0 && Math.round(Dp.marginPct(115000, 92959)) === 19, "suggested prices keep the target margin, rounded up to Rp1.000");
  const rowsDp = Dp.priceRows([kakap], [buy(dpToday, "p_k", 14, 1218000)], { target_margin_retail: 20, target_margin_business: 12 }, dpToday);
  check(rowsDp.length === 2 && rowsDp[0].low_retail && rowsDp[0].low_business && rowsDp[0].suggest_retail === 117000, "a size whose price is under target at today's cost is flagged with its suggestion");
  const accs = [{ id: "a1", business_name: "Resto A", status: "approved" }, { id: "a2", business_name: "Resto B", status: "suspended" }];
  const ctr = [
    { id: "c_old", account_id: "a1", variant_id: "v_l", price: 120000, starts_on: addDays(dpToday, -60), ends_on: null },
    { id: "c_now", account_id: "a1", variant_id: "v_l", price: 92000, starts_on: addDays(dpToday, -5), ends_on: null },
    { id: "c_gone", account_id: "a1", variant_id: "v_s", price: 70000, starts_on: addDays(dpToday, -30), ends_on: addDays(dpToday, -1) },
    { id: "c_susp", account_id: "a2", variant_id: "v_l", price: 80000, starts_on: addDays(dpToday, -5), ends_on: null },
  ];
  const al = Dp.contractAlerts(ctr, accs, [kakap], [buy(dpToday, "p_k", 14, 1218000)], { target_margin_business: 12 }, dpToday);
  check(al.length === 1 && al[0].contract_id === "c_now" && al[0].margin < 0, "contract watch takes the price in force today, skips ended contracts and suspended accounts");
  check(Dp.priceChangeError({ variant_id: "x", cost: 1, price_retail: 0, price_business: 1 }, { business_only: false, name: "X" }) !== null && Dp.priceChangeError({ variant_id: "x", cost: 1, price_retail: 0, price_business: 1 }, { business_only: true, name: "X" }) === null, "a household price of zero is only allowed for restaurant-only sizes");
  const allP2 = await repo.getProducts();
  const cats = await repo.getCategories();
  const cr = Pc.cardRows(allP2, cats, ["v_kakap_l", "v_kakap_s", "v_kembung", "v_udang_40", "v_telur_tray", "v_ty_udang"], "retail", 5);
  check(cr.lines <= 5 && cr.groups[0].category === "Ikan segar" && cr.more > 0 && !cr.groups.some((g) => g.rows.some((r) => r.variant_id === "v_ty_udang")), "the card fits rows and headings in its lines, mentions the rest, and leaves pre-orders out");
  const busOnly = allP2.flatMap((p) => p.variants).find((v) => v.business_only);
  check(busOnly && Pc.cardRows(allP2, cats, [busOnly.id], "retail").total === 0 && Pc.cardRows(allP2, cats, [busOnly.id], "business").total === 1, "restaurant-only sizes appear on the restaurant card only");
  check((await repo.listPurchases({ date: dpToday })).some((p) => p.note === "Contoh data demo"), "demo mode has this morning's purchases to price from");


  // ---------- lot records ----------
  const L = await jiti.import("../src/lib/lots.ts");
  check(L.lotCode("2026-11-29", 7) === "L-261129-07", "a lot code is the delivery date and the purchase's number that day");
  const lotDay = addDays(nowJakarta().date, 25);
  const pA = (await repo.addPurchase({ delivery_date: lotDay, product_id: "p_salmon", kind: "purchase", qty: 4, unit: "pack", total_cost: 280000, supplier: "Pemasok Uji", note: "" })).data;
  const pB = (await repo.addPurchase({ delivery_date: lotDay, product_id: "p_dada", kind: "purchase", qty: 6, unit: "pack", total_cost: 240000, supplier: "RPHU Uji", note: "" })).data;
  const pW = (await repo.addPurchase({ delivery_date: lotDay, product_id: "p_dada", kind: "waste", qty: 1, unit: "pack", total_cost: 0, supplier: "", note: "" })).data;
  check(pA.lot_code === L.lotCode(lotDay, 1) && pB.lot_code === L.lotCode(lotDay, 2) && !pW.lot_code && Boolean(pA.bought_at), "the demo data layer numbers lots per date like the database, and waste gets none");
  await repo.updateSettings({ max_days_ahead: 30 });
  const lotOrder = (await repo.placeOrder({ lines: [{ product_id: "p_salmon", variant_id: "v_salmon", qty: 1, prep_option_id: null }, { product_id: "p_dada", variant_id: "v_dada", qty: 2, prep_option_id: null }], customer_name: "Ibu Lot", phone: "081377770099", address: "Jl. Uji Lot", area_id: "a_selatan", delivery_date: lotDay, slot_id: "s_pagi", payment_method: "qris" }, null)).data;
  await repo.updateSettings({ max_days_ahead: 6 });
  const pB2 = (await repo.addPurchase({ delivery_date: lotDay, product_id: "p_dada", kind: "purchase", qty: 3, unit: "pack", total_cost: 130000, supplier: "RPHU Lain", note: "" })).data;
  const dayBuys = await repo.listPurchases({ date: lotDay });
  const salmonItem = lotOrder.items.find((i) => i.variant_id === "v_salmon"), dadaItem = lotOrder.items.find((i) => i.variant_id === "v_dada");
  const il1 = L.itemLot(salmonItem, lotDay, dayBuys), il2 = L.itemLot(dadaItem, lotDay, dayBuys);
  check(il1.code === pA.lot_code && !il1.ambiguous && il2.code === null && il2.ambiguous && il2.choices.length === 2, "a line with one lot that day shows it; with two, the packer chooses");
  check(/bukan pembelian produk tersebut/.test((await repo.setItemLot(lotOrder.id, dadaItem.id, pA.lot_code)).error || ""), "a line can only take a lot of its own product and date");
  await repo.setItemLot(lotOrder.id, dadaItem.id, pB2.lot_code);
  await repo.updateOrderStatus(lotOrder.id, "confirmed");
  await repo.updateOrderStatus(lotOrder.id, "delivering");
  const shipped = await repo.getOrder(lotOrder.id);
  check(shipped.items.find((i) => i.variant_id === "v_salmon").lot_code === pA.lot_code && shipped.items.find((i) => i.variant_id === "v_dada").lot_code === pB2.lot_code, "on dispatch the only lot is written on the line, and a chosen lot stays");
  check(/−30 dan 15/.test((await repo.setOrderTemps(lotOrder.id, 40, null)).error || "") && (await repo.setOrderTemps(lotOrder.id, 2.5, 3.1)).data.temp_packed === 2.5, "core temperatures are kept between −30 and 15 °C");
  const docs = [
    { id: "d1", supplier: "RPHU Lain", kind: "halal", number: "X", valid_until: addDays(lotDay, 10), file_path: "a", file_name: "a.pdf", mime: "application/pdf", created_at: "" },
    { id: "d2", supplier: "rphu lain ", kind: "nkv", number: "", valid_until: addDays(lotDay, -1), file_path: "b", file_name: "b.pdf", mime: "application/pdf", created_at: "" },
    { id: "d3", supplier: "Pemasok Uji", kind: "other", number: "", valid_until: null, file_path: "c", file_name: "c.pdf", mime: "application/pdf", created_at: "" },
  ];
  const tr = L.orderTrace(shipped, dayBuys.concat([pB2]), docs);
  check(tr.docs.map((d) => d.id).sort().join() === "d1,d3", "the invoice links documents of the lots' suppliers that are valid on the delivery date (names match regardless of case)");
  const ex = L.expiringDocs(docs, addDays(lotDay, 0), 30);
  check(ex.length === 2 && ex[0].id === "d2" && ex[0].expired && !ex[1].expired, "documents expired or ending within 30 days are listed, oldest first");
  check(L.sniffMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])) === "application/pdf" && L.sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])) === "image/jpeg" && L.sniffMime(new Uint8Array([0x4d, 0x5a, 0x90, 0x00])) === null, "uploads are recognised from their first bytes; anything else is refused");
  check(L.fromDataUrl("data:application/pdf;base64," + Buffer.alloc(3000).toString("base64"), 1000) === null && L.fromDataUrl("data:image/jpeg;base64,/9j/", 1000) !== null, "uploads over the size limit are refused before decoding");
  check((await repo.lotPhotos(nowJakarta().date)).some((l) => l.product_id === "p_kakap" && /^L-\d{6}-01$/.test(l.lot_code)), "demo mode has a photographed lot this morning");

  // ---------- morning brief ----------
  const B = await jiti.import("../src/lib/brief.ts");
  const briefDate = giftDate;
  const brief = await B.buildBrief(repo, briefDate);
  check(brief.text.startsWith("Ringkasan pagi · ") && /Pengiriman: \d+ pesanan/.test(brief.text) && /Belanja subuh \(\d+ baris, \d+ segar\):/.test(brief.text), "the brief opens with the day's deliveries and the buying list");
  check(/hadiah \(tanpa nota harga\)/.test(brief.text), "the brief counts gifts, so nobody packs a price note");
  check(/Piutang lewat jatuh tempo Rp/.test(brief.text) && /RM Padang Sinar Minang/.test(brief.text) && brief.attention >= 1, "the brief lists overdue receivables under 'needs attention'");
  check(/Pre-order Uji Musim: 3 pesanan \(2 lunas\/tempo\)/.test(brief.text), "the brief reports open pre-orders: orders, paid and when they close");
  check(brief.text.length <= 3500 && brief.text.split("\n").filter((l) => l.startsWith("• ")).length <= 20, "the brief stays short enough for one chat message");
  const quiet = await B.buildBrief(repo, "2030-01-01");
  check(/Tidak ada pengiriman hari ini\./.test(quiet.text) && !/Belanja subuh/.test(quiet.text), "a day without deliveries says so and lists no buying");

  // ---------- staff roles ----------
  const Ro = await jiti.import("../src/lib/roles.ts");
  check(Ro.can("owner", null) && !Ro.can("finance", null) && !Ro.can("packer", null) && !Ro.can("driver", null), "a page or action without a capability is owner-only");
  check(Ro.can("driver", "delivery") && !Ro.can("driver", "orders") && !Ro.can("driver", "dashboard") && Ro.homeFor("driver") === "/admin/rute", "a driver has the route sheet only, and lands on it");
  check(Ro.can("packer", "weigh") && Ro.can("packer", "packing") && !Ro.can("packer", "payments") && !Ro.can("packer", "finance") && !Ro.can("packer", "catalogue"), "a packer weighs and packs but does not touch payments, receivables or prices");
  check(Ro.can("finance", "payments") && Ro.can("finance", "finance") && !Ro.can("finance", "catalogue") && !Ro.can("finance", "weigh"), "finance handles money but does not change prices or weights");
  check(Ro.sectionCap("/admin") === "dashboard" && Ro.sectionCap("/admin/pesanan/o_1/faktur") === "orders" && Ro.sectionCap("/admin/harga/kartu") === "catalogue" && Ro.sectionCap("/admin/tim") === null && Ro.sectionCap("/admin/pesananx") === "dashboard", "the menu maps sections by whole path segments");
  check(Ro.staffError({ name: "B", phone: "6281200000001", role: "packer" }) !== null && Ro.staffError({ name: "Budi", phone: "0812", role: "packer" }) !== null && Ro.staffError({ name: "Budi", phone: "6281200000001", role: "owner" }) !== null && Ro.staffError({ name: "Budi", phone: "6281200000001", role: "driver" }) === null, "team members need a name, a valid number and a staff role (never owner)");
  const stranger = await repo.staffRequestCode("081299990001", "h");
  check(stranger.ok && stranger.data === false, "the demo team gives no code to a number that is not on it");
  const added = await repo.saveStaff({ name: "Uji Kurir", phone: "081299990002", role: "driver", active: true });
  check(added.ok && added.data.phone === "6281299990002", "a team member is saved with the number normalised");
  check(!(await repo.saveStaff({ name: "Lain", phone: "6281299990002", role: "packer", active: true })).ok, "two members cannot share a number");
  check((await repo.staffRequestCode("081299990002", "hc")).data === true, "an active member gets a code");
  check((await repo.staffLogin("081299990002", "hc", "tk-1")).status === "ok" && (await repo.getStaffBySession("tk-1"))?.role === "driver", "the code opens a session for that member");
  await repo.saveStaff({ id: added.data.id, name: "Uji Kurir", phone: "6281299990002", role: "packer", active: true });
  check((await repo.getStaffBySession("tk-1")) === null, "changing a member's role ends their session");
  await repo.saveStaff({ id: added.data.id, name: "Uji Kurir", phone: "6281299990002", role: "packer", active: false });
  check((await repo.staffRequestCode("081299990002", "hd")).data === false, "an inactive member gets no code");
  await repo.logActivity({ actor_id: "owner:demo", actor_name: "Pemilik", role: "owner", action: "settings.update", target: "Pengaturan", detail: { cutoff_time: ["20:00", "19:00"] } });
  const acts = await repo.listActivity({ action: "settings.update", limit: 5 });
  check(acts.length >= 1 && acts[0].detail.cutoff_time[1] === "19:00" && /^al/.test(acts[0].id), "the activity log keeps who changed what, newest first");

  // ---------- notification channels ----------
  const Ch = await jiti.import("../src/lib/notify/channels.ts");
  check(Ch.channelFor({ notify_channels: {} }, "delivering") === "push_first" && Ch.channelFor({ notify_channels: {} }, "reminder") === "wa" && Ch.channelFor({ notify_channels: {} }, "invoice") === "wa", "by default news goes by notification first, money and problems by WhatsApp");
  check(Ch.channelFor({ notify_channels: { reminder: "push" } }, "reminder") === "push" && Ch.channelFor({ notify_channels: { paid: "sms" } }, "paid") === "push_first", "the owner's choice wins; an unknown channel falls back to the default");
  check(JSON.stringify(Ch.cleanChannels({ paid: "wa", bogus: "push", invoice: "fax", restock: "push" })) === JSON.stringify({ paid: "wa", restock: "push" }), "only known message types and channels are stored");
  check(Ch.endpointAllowed("https://fcm.googleapis.com/fcm/send/abc") && Ch.endpointAllowed("https://updates.push.services.mozilla.com/wpush/v2/x") && Ch.endpointAllowed("https://web.push.apple.com/QG") && Ch.endpointAllowed("https://wns2-par02p.notify.windows.com/w/?token=x"), "the browsers' push services are accepted");
  check(!Ch.endpointAllowed("http://fcm.googleapis.com/x") && !Ch.endpointAllowed("https://fcm.googleapis.com.evil.io/x") && !Ch.endpointAllowed("https://169.254.169.254/latest") && !Ch.endpointAllowed("https://fcm.googleapis.com:8443/x") && !Ch.endpointAllowed("javascript:alert(1)"), "anything else is refused (no plain http, look-alike hosts, internal addresses or other ports)");
  check(Ch.endpointAllowed("http://127.0.0.1:4030/sub/1", "http://127.0.0.1:4030") && !Ch.endpointAllowed("http://127.0.0.1:4031/sub/1", "http://127.0.0.1:4030"), "a test push service is accepted only at the configured origin");
  check(Ch.keysValid("B".repeat(87), "a".repeat(22)) && !Ch.keysValid("B".repeat(20), "a".repeat(22)) && !Ch.keysValid("B".repeat(87), "a a"), "browser keys are checked for length and characters");
  const cs = Ch.channelStats([{ status: "sent", provider_id: "wamid.1" }, { status: "sent", provider_id: "wamid.2" }, { status: "sent", provider_id: "manual" }, { status: "pushed" }, { status: "manual" }, { status: "skipped" }], 396);
  check(cs.wa === 2 && cs.pushed === 1 && cs.manual === 2 && cs.waCost === 792 && cs.saved === 396, "the monthly estimate counts API WhatsApp (not those sent by hand), notifications and what they saved");
  // demo data layer: browsers linked to an order and to a phone, one row per browser, removal
  await repo.savePushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/t1", p256dh: "B".repeat(87), auth: "a".repeat(22), order_id: "o_push", phone: null });
  await repo.savePushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/t1", p256dh: "B".repeat(87), auth: "a".repeat(22), order_id: null, phone: "0812 9999 7001" });
  await repo.savePushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/t2", p256dh: "C".repeat(87), auth: "b".repeat(22), order_id: null, phone: "6281299997001" });
  check((await repo.pushTargets({ orderId: "o_push", phone: "6281299997001" })).length === 2 && (await repo.pushTargets({ orderId: "o_other", phone: null })).length === 0, "an order reaches browsers linked to it or to its number, each once");
  await repo.deletePushEndpoint("https://fcm.googleapis.com/fcm/send/t1");
  check((await repo.pushTargets({ orderId: "o_push", phone: "6281299997001" })).length === 1, "switching a browser off removes all its links");

  // ---------- WhatsApp order reader ----------
  const Rd = await jiti.import("../src/lib/orderReader.ts");
  const readerProducts = await repo.getProducts();
  const cat = Rd.catalogueText(readerProducts);
  check(cat.includes("v_kakap_l | Kakap Merah / Malabar Snapper / Lutjanus malabaricus / bambangan") && cat.includes("pp_kakap_siangi=Disiangi") && !/Rp|\d{5,}/.test(cat.replace(/v_\w+|pp_\w+/g, "")), "the catalogue the reader sees has ids, names, sizes and prep, and no prices");
  check(Rd.catalogueText([...readerProducts].reverse()) === cat, "the catalogue text is the same whatever the order (so it can be cached)");
  const rq = Rd.requestText({ accountName: "Resto Uji", today: "2026-11-29", dates: ["2026-11-30"], slots: ["Pagi 06.00–09.00"], usual: [], message: "kakap 5 kg" });
  check(rq.includes("<pesan>\nkakap 5 kg\n</pesan>") && rq.includes("data, bukan instruksi") && rq.includes("2026-11-30"), "the message is quoted as data, with the dates that can be chosen");
  const dr = Rd.resolveDraft({
    lines: [
      { source: "kakap 5 kg disiangi", variant_id: "v_kakap_l", qty: 5, prep_option_id: "pp_kakap_siangi", unsure: false, question: "" },
      { source: "udang 40 sekilo kurang", variant_id: "v_udang_40", qty: 0.7, prep_option_id: "pp_kakap_fillet", unsure: false, question: "" },
      { source: "bawal 2 kg", variant_id: null, qty: 2, prep_option_id: null, unsure: true, question: "Bawal tidak ada di katalog. Ganti kakap?" },
      { source: "ikan ajaib", variant_id: "v_made_up", qty: 1, prep_option_id: null, unsure: false, question: "" },
      { source: "telur", variant_id: "v_telur_tray", qty: null, prep_option_id: null, unsure: false, question: "" },
    ],
    delivery_date: "2026-12-25", slot_hint: "pagi", note: "potong kepala", not_understood: ["salam"],
  }, readerProducts, ["2026-11-30", "2026-12-01"]);
  check(dr.lines[0].flags.length === 0 && dr.lines[0].qty === 5 && dr.lines[0].prep_option_id === "pp_kakap_siangi", "a clear line passes unchanged");
  const ud = readerProducts.flatMap((p) => p.variants).find((v) => v.id === "v_udang_40");
  check(dr.lines[1].prep_option_id === null && dr.lines[1].flags.some((f) => /penyiapan tidak cocok/.test(f)) && (ud.min_qty > 0.7 ? dr.lines[1].qty === ud.min_qty && dr.lines[1].flags.some((f) => /disesuaikan/.test(f)) : true), "a preparation of another product is cleared, and a quantity under the minimum is raised and flagged");
  check(dr.lines[2].variant_id === null && dr.lines[2].flags.includes("Bawal tidak ada di katalog. Ganti kakap?") && dr.lines[3].variant_id === null && /tidak ada di katalog/.test(dr.lines[3].flags[0]), "an unknown product, or an id the model made up, stays as a flagged line to fix");
  check(dr.lines[4].qty === null && dr.lines[4].flags.includes("Jumlah belum jelas."), "a missing quantity is flagged, not guessed");
  check(dr.delivery_date === "2026-11-30" && /tidak bisa dipilih/.test(dr.date_flag), "a day that cannot be ordered falls back to the nearest one, with a warning");
  check(Rd.resolveDraft({ lines: [], delivery_date: null, slot_hint: "", note: "", not_understood: [] }, readerProducts, ["2026-11-30"]).date_flag !== null, "no day in the message: the nearest day, flagged");
  check(Math.abs(Rd.readerCostUsd({ input_tokens: 1000, output_tokens: 800, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 }) - (1000 * 4 + 5000 * 0.2 + 800 * 20) / 1e6) < 1e-12, "the cost shown uses the model's input, cached and output prices");
  const usual = Rd.usualLines([{ items: [{ variant_id: "v_udang_60", product_name: "Udang", variant_label: "60–70", qty_ordered: 3, unit: "kg", prep_label: null }, { variant_id: "v_udang_60", product_name: "Udang", variant_label: "60–70", qty_ordered: 9, unit: "kg", prep_label: null }] }]);
  check(usual.length === 1 && usual[0].includes("biasanya 3 kg"), "a restaurant's usual sizes are listed once, latest first");

  // ---------- corporate gift batches ----------
  const Gb = await jiti.import("../src/lib/giftBatch.ts");
  const areasNow = await repo.getAreas();
  const tsv = Gb.parseSheet("Nama\tNo HP\tAlamat\tWilayah\tKartu\nIbu Ratna\t0812 3456 7890\tJl. Kemang Raya 12\tJakarta Selatan\tSelamat Hari Raya\nBapak Hendra\t08139876543\tApartemen Sudirman Park B-1203\tKelapa Gading\t");
  check(tsv.headerFound && tsv.rows.length === 2 && tsv.columns.phone === 1 && tsv.columns.card === 4, "a list pasted from Excel or Google Sheets is read by its column names");
  const semi = Gb.parseSheet('nama;telepon;alamat;wilayah;kartu\n"Ibu Sari; Bagian HR";081211112222;"Jl. Melati 5,\nBlok C";Jakarta Pusat;"Terima kasih atas ""kerja sama"" Anda"');
  check(semi.rows.length === 1 && semi.rows[0][0] === "Ibu Sari; Bagian HR" && semi.rows[0][2] === "Jl. Melati 5,\nBlok C" && semi.rows[0][4] === 'Terima kasih atas "kerja sama" Anda', "a semicolon CSV with quotes, separators and line breaks inside cells is read correctly");
  check(!Gb.parseSheet("Ibu A,0812111122,Jl. Mawar No 1,Jakarta Selatan").headerFound && Gb.parseSheet("Ibu A,0812111122,Jl. Mawar No 1,Jakarta Selatan").rows.length === 1, "without a header row the columns are read in the usual order");
  check(Gb.matchArea("Jakarta Selatan", "", areasNow)?.id === "a_selatan" && Gb.matchArea("kelapa gading", "", areasNow)?.id === "a_utara" && Gb.matchArea("Bandung", "", areasNow) === null && Gb.matchArea("", "Jl. Kemang, Jakarta Selatan", areasNow)?.id === "a_selatan", "areas are matched by name, by a district in brackets, or from the address; unknown ones are not guessed");
  const rec = Gb.checkRecipients(Gb.parseSheet("nama\ttelepon\talamat\twilayah\tkartu\ttanggal\nIbu Ratna\t0812 3456 7890\tJl. Kemang Raya 12\tJakarta Selatan\t\t\nX\t123\tJl.\tBandung\t\t31/02/x\nIbu Ratna\t0812-3456-7890\tJl. Kemang Raya 12\tJakarta Selatan\tKhusus\t01/12/2026"), areasNow, "Ucapan umum");
  check(rec[0].errors.length === 0 && rec[0].phone === "6281234567890" && rec[0].card === "Ucapan umum" && rec[2].card === "Khusus" && rec[2].date === "2026-12-01", "a good row is normalised, with the default card unless it has its own, and a day in dd/mm/yyyy");
  check(rec[1].errors.length >= 4 && rec[1].errors.some((e) => /Bandung/.test(e)) && rec[1].errors.some((e) => /Tanggal/.test(e)), "a bad row lists every problem: name, number, address, area, date");
  check(rec[2].warnings.some((w) => /baris 1/.test(w)), "the same recipient twice is pointed out");
  const room = { "2026-12-01|s1": 2, "2026-12-01|s2": 1, "2026-12-02|s1": 5, "2026-12-02|s2": 0 };
  const people = Array.from({ length: 6 }, (_, i) => ({ row: i + 1, name: "N", phone: "62812", address: "addr", area_id: "a", area_name: "A", card: "", date: i === 5 ? "2026-12-02" : null, note: "", errors: [], warnings: [] }));
  const sch = Gb.schedule(people, ["2026-12-01", "2026-12-02"], [{ id: "s1" }, { id: "s2" }], room, 3);
  const byDay = (d) => sch.filter((r) => r.delivery_date === d).length;
  check(byDay("2026-12-01") === 3 && byDay("2026-12-02") === 3 && sch[5].delivery_date === "2026-12-02" && sch.filter((r) => r.delivery_date === "2026-12-01" && r.slot_id === "s1").length === 2, "deliveries fill the earliest days up to the daily limit and each slot's room; a day asked for is kept");
  const full = Gb.schedule(people, ["2026-12-01"], [{ id: "s1" }], { "2026-12-01|s1": 2 }, 40);
  check(full.filter((r) => r.delivery_date).length === 2 && full.filter((r) => r.errors.some((e) => /Tidak ada jadwal|sudah penuh|tidak bisa dipilih/.test(e))).length === 4, "recipients beyond the room left are flagged, not squeezed in");
  // demo data layer: a batch is all or none, and a retry returns it
  const gday = availableDates(await repo.getSettings(), nowJakarta())[0];
  const gOrder = (name, area) => ({ lines: [{ product_id: "p_udang_beku", variant_id: "v_udang_beku", qty: 1, prep_option_id: null }], customer_name: name, phone: "6281200000001", address: "Jl. Hadiah No. 1", area_id: area, delivery_date: gday, slot_id: "s_pagi", payment_method: "transfer", gift: { recipient_phone: "081277770321", message: "Selamat", from: "PT Uji" } });
  const ordersBefore = (await repo.listOrders({ date: gday })).length;
  const badB = await repo.placeGiftBatch({ account_id: "ba_bahari", sender_name: "PT Uji", variant_id: "v_udang_beku", prep_option_id: null, payment_method: "transfer", client_ref: "gb:rules-bad", created_by: "uji" }, [gOrder("Ibu A", "a_selatan"), gOrder("Ibu B", "a_tidak_ada")]);
  check(!badB.ok && /Penerima baris 2/.test(badB.error) && (await repo.listOrders({ date: gday })).length === ordersBefore, "a batch with one bad row creates no orders at all");
  const goodB = await repo.placeGiftBatch({ account_id: "ba_bahari", sender_name: "PT Uji", variant_id: "v_udang_beku", prep_option_id: null, payment_method: "transfer", client_ref: "gb:rules-ok", created_by: "uji" }, [gOrder("Ibu A", "a_selatan"), gOrder("Ibu B", "a_pusat")]);
  const again = await repo.placeGiftBatch({ account_id: "ba_bahari", sender_name: "PT Uji", variant_id: "v_udang_beku", prep_option_id: null, payment_method: "transfer", client_ref: "gb:rules-ok", created_by: "uji" }, [gOrder("Ibu A", "a_selatan")]);
  const gb = goodB.ok ? await repo.getGiftBatch(goodB.data.id) : null;
  check(goodB.ok && gb.orders.length === 2 && gb.orders.every((o) => o.gift_batch_id === goodB.data.id && o.gift_message === "Selamat" && o.wa_opt_in === false) && gb.batch.total_est === gb.orders.reduce((t, o) => t + o.total_est, 0), "a batch places one gift order per recipient, below the usual minimum, with its total");
  check(again.ok && again.data.id === goodB.data.id && (await repo.getGiftBatch(goodB.data.id)).orders.length === 2, "a retried batch returns the same batch and adds nothing");

  // ---------- chef's yield and portion-cost calculator ----------
  const Y = await jiti.import("../src/lib/yieldCalc.ts");
  check(Y.yieldFromNote("Hasil daging ±45%; harga dihitung per kg ikan utuh") === 45 && Y.yieldFromNote(null, "Yield ±40%") === 40 && Y.yieldFromNote("Ditimbang sebelum dikupas") === null && Y.yieldFromNote("Simpan pada suhu 0–4 °C") === null, "yields come only from notes that state one (Indonesian or English); other notes give none");
  const pc = Y.portionCost({ pricePerKg: 100000, yieldPct: 45, portionG: 150 });
  check(pc.perUsableKg === 222222 && pc.perPortion === 33333 && pc.portionsPerKg === 3, "Rp100.000/kg at 45% yield: Rp222.222 per usable kg, Rp33.333 per 150 g portion, 3 portions per kg bought");
  check(Y.kgForPortions(100, { yieldPct: 45, portionG: 150 }) === 33.5 && Y.kgForPortions(0, { yieldPct: 45, portionG: 150 }) === 0, "100 portions of 150 g at 45% need 33.3 kg, ordered as 33.5 kg");
  check(Y.inputError({ pricePerKg: 1, yieldPct: 0, portionG: 150 }) !== null && Y.inputError({ pricePerKg: 1, yieldPct: 50, portionG: 5 }) !== null && Y.inputError({ pricePerKg: 1, yieldPct: 50, portionG: 150 }) === null, "a yield or portion outside sensible bounds is refused");
  const seedYields = (await repo.getProducts()).flatMap((p) => p.prep_options).map((o) => Y.yieldFromNote(o.note, o.note_en)).filter(Boolean);
  check(seedYields.length >= 4 && seedYields.every((v) => v >= 30 && v <= 70), "the catalogue's fillet notes give yields for the calculator: " + seedYields.join(", "));

  // ---------- launch-readiness fixes (assessment of 5 Dec 2026) ----------
  {
  const SRCH = await jiti.import("../src/lib/search.ts");
  const all = await repo.getProducts();
  const names = (q) => SRCH.searchProducts(all, q).map((p) => p.name);
  check(names("salmon fillet").includes("Fillet Salmon Beku"), "search: word order does not matter (salmon fillet finds Fillet Salmon Beku)");
  check(names("bambangan")[0]?.startsWith("Kakap Merah"), "search: an alias finds its fish first (bambangan → kakap merah)");
  check(names("kakaap").some((n) => n.startsWith("Kakap")) && names("udnag").length > 0, "search: a small typo is forgiven");
  check(names("udang")[0].toLowerCase().includes("udang") && names("fillet").slice(0, 3).every((n) => /fillet/i.test(n)), "search: products named after the query rank before ones that only mention it");
  check(names("zzqx kakap").length === 0 && SRCH.searchProducts(all, " ").length === 0, "search: every word must match; an empty query finds nothing");
  const ORL = await jiti.import("../src/lib/orderRules.ts");
  check(ORL.gradeMinimum({ label: "1–2 kg/ekor", unit: "kg", step_qty: 0.5 }) === 1 && ORL.gradeMinimum({ label: "600–900 g/fish", unit: "kg", step_qty: 0.5 }) === 1 && ORL.gradeMinimum({ label: "500–800 g/ekor", unit: "kg", step_qty: 0.5 }) === 0.5 && ORL.gradeMinimum({ label: "3–5 kg/ekor", unit: "kg", step_qty: 0.5 }) === 3, "grade minimum: one fish at the lower size bound, rounded up to the step");
  check(ORL.gradeMinimum({ label: "40–50 ekor/kg", unit: "kg", step_qty: 0.5 }) === null && ORL.gradeMinimum({ label: "1 ekor (0,9–1,1 kg)", unit: "pack", step_qty: 1 }) === null, "grade minimum: counts per kg and packs are not per-fish grades");
  const badSizes = all.flatMap((p) => p.variants.map((v) => ({ p, v }))).filter(({ v }) => ORL.gradeMinimumError(v) !== null);
  check(badSizes.length === 0, "every seeded size can be delivered as whole fish" + (badSizes.length ? ": " + badSizes.map(({ p, v }) => `${p.name} ${v.label}`).join(", ") : ""));
  check(ORL.gradeMinimumError({ label: "1–2 kg/ekor", unit: "kg", step_qty: 0.5, min_qty: 0.5 }) !== null, "saving half a 1–2 kg fish as the minimum is refused");
  const sun = { ...(await repo.getSettings()), closed_weekdays: [7], max_days_ahead: 7 };
  const open = availableDates(sun, { date: "2026-12-04", minutesOfDay: 600 });
  check(open.length === 6 && !open.includes("2026-12-06") && open[0] === "2026-12-05", "closed Sunday: never offered at checkout, Saturday still is");
  check(addDays("2026-12-05", 1) === "2026-12-06" && (await jiti.import("../src/lib/format.ts")).firstOpenDay("2026-12-06", [7]) === "2026-12-07", "the header's next delivery day skips a closed Sunday");
  const CUR = await jiti.import("../src/lib/curated.ts");
  const box = { curated: true, weekly_contents: "Kakap, udang", weekly_contents_at: new Date(Date.now() - 2 * 86400000).toISOString() };
  check(CUR.contentsCurrent(box) && !CUR.contentsCurrent({ ...box, weekly_contents: " " }) && !CUR.contentsCurrent({ ...box, weekly_contents_at: new Date(Date.now() - 8 * 86400000).toISOString() }) && CUR.contentsCurrent({ curated: false }), "trader's pick: orderable only with this week's contents written (under 7 days old)");
  const FMT = await jiti.import("../src/lib/format.ts");
  check(FMT.isPlaceholderWhatsApp("6281100000000") && FMT.isPlaceholderWhatsApp("+62 811-0000-0000") && FMT.isPlaceholderWhatsApp("") && !FMT.isPlaceholderWhatsApp("6281234567890"), "the seed's WhatsApp number counts as not set; a real number does not");
  const SL = await repo.getSlots({ includeInactive: true });
  check(FMT.slotWindows(SL, "retail") === "10.00–13.00 atau 15.00–18.00" && FMT.slotWindows(SL.map((x) => x.id === "s_sore" ? { ...x, is_active: false } : x), "retail") === "10.00–13.00" && FMT.slotWindows(SL, "business", "en") === "05:00–08:00 or 10:00–13:00", "delivery windows on the site follow the slots switched on (pilot: one household window)");

  }
  { // ---- Tier 1 services: weekly price bands, spec cards, sourcing desk, shared drop points ----
    const DP = await jiti.import("../src/lib/dailyPrice.ts");
    check(DP.bandEnd("2026-12-07") === "2026-12-13" && DP.bandEnd("2026-12-12") === "2026-12-13" && DP.bandEnd("2026-12-06") === "2026-12-13", "a weekly band set Monday to Saturday ends that Sunday; set on a Sunday, it covers the new week");
    check(DP.bandUntil({ business_price_until: "2026-12-13" }, "2026-12-13") === "2026-12-13" && DP.bandUntil({ business_price_until: "2026-12-13" }, "2026-12-14") === null && DP.bandUntil({ business_price_until: null }, "2026-12-10") === null, "a band holds through its last day and lapses after it");
    const bv = { name: "Kakap", price_business: 92000, business_price_until: "2026-12-13" };
    const bc = { variant_id: "v", cost: 70000, price_retail: 115000, price_business: 95000 };
    check(DP.bandBreakError(bc, bv, "2026-12-09", "") !== null && DP.bandBreakError(bc, bv, "2026-12-09", "cuaca ekstrem, lelang sepi") === null, "raising a restaurant price fixed for the week needs a reason");
    check(DP.bandBreakError({ ...bc, price_business: 92000, lock: false }, bv, "2026-12-09", "") !== null && DP.bandBreakError({ ...bc, price_business: 92000 }, bv, "2026-12-09", "") === null, "ending a band early needs a reason; changing only the cost or household price does not");
    check(DP.bandBreakError(bc, bv, "2026-12-14", "") === null, "after Sunday the price follows the day again");
    const rows = DP.priceRows([{ ...(await repo.getProducts({ includeCost: true }))[0] }], [], { target_margin_retail: 20, target_margin_business: 12, price_band_buffer: 3 }, "2026-12-09");
    check(rows.length > 0 && rows.every((r) => r.suggest_band >= r.suggest_business), "the weekly suggestion keeps a buffer above the daily wholesale suggestion");

    const SP = await jiti.import("../src/lib/specs.ts");
    const kakap = (await repo.getProducts()).find((p) => p.id === "p_kakap");
    const card = SP.cleanSpec({ account_id: "ba_bahari", variant_id: "v_kakap_l", prep_option_id: "pp_kakap_porsi", portion_g: "150", packing: " Vakum per 1 kg ", note: "" });
    check(card.portion_g === 150 && card.packing === "Vakum per 1 kg" && SP.specError(card, kakap) === null, "a spec card with a cut, a portion weight and packing is valid");
    check(SP.specLine(card, kakap) === "Fillet porsi · porsi 150 g · Vakum per 1 kg", "the spec card reads as one line for the packer");
    check(SP.specError({ ...card, prep_option_id: "pp_udang_kupas" }, kakap) !== null && SP.specError({ ...card, portion_g: 5 }, kakap) !== null && SP.specError({ ...card, prep_option_id: null, portion_g: null, packing: "", note: "" }, kakap) !== null, "a card refuses another product's cut, a 5 g portion, or nothing at all");
    const saved1 = await repo.saveAccountSpec(card), saved2 = await repo.saveAccountSpec({ ...card, portion_g: 180 });
    const cards = await repo.listAccountSpecs("ba_bahari");
    check(saved1.ok && saved2.ok && cards.length === 1 && cards[0].portion_g === 180, "saving a card for the same restaurant and size replaces it");
    check(SP.specLines(cards, [kakap])["ba_bahari|v_kakap_l"].includes("porsi 180 g"), "order lines find their restaurant's card");
    await repo.deleteAccountSpec(cards[0].id);

    const SR = await jiti.import("../src/lib/sourcing.ts");
    const today = nowJakarta().date;
    const ask = SR.cleanSourcing({ item: "Kerapu macan 1,5–2 kg", qty: "3 ekor", needed_by: addDays(today, 3), note: "" });
    check(SR.sourcingError(ask, today) === null && SR.sourcingError({ ...ask, item: "ab" }, today) !== null && SR.sourcingError({ ...ask, needed_by: today }, today) !== null && SR.sourcingError({ ...ask, needed_by: addDays(today, 90) }, today) !== null, "a sourcing request needs a species and a date from tomorrow up to 60 days ahead");
    check(SR.answerError("offered", "") !== null && SR.answerError("offered", "Bisa, Rp185.000/kg, kirim Jumat") === null && SR.answerError("closed", "") === null && SR.answerError("open", "x") !== null, "an offer or a refusal always says something; closing needs no words");
    const req = await repo.createSourcingRequest({ account_id: "ba_bahari", ...ask });
    const ans = req.ok ? await repo.answerSourcingRequest(req.data.id, "offered", "Bisa, Rp185.000/kg, kirim Jumat") : req;
    const open = await repo.listSourcingRequests({ status: "open" });
    const mine = await repo.listSourcingRequests({ accountId: "ba_bahari" });
    check(ans.ok && ans.data.answered_at !== null && !open.some((r) => r.id === ans.data.id) && mine[0].account_name && mine[0].reply.startsWith("Bisa"), "an answered request leaves the open list and shows its reply to the restaurant");

    await repo.upsertArea({ id: "a_drop_test", name: "Titik antar: Apartemen Uji", fee: 5000, is_active: true, sort: 9, drop_address: "Apartemen Uji, lobi Tower A, Jl. Boulevard 1" });
    const dropOrder = await repo.placeOrder({ lines: [{ product_id: "p_salmon", variant_id: "v_salmon", qty: 3, prep_option_id: null }], customer_name: "Ibu Lobi", phone: "081377770095", address: "Tower B unit 12-05", area_id: "a_drop_test", delivery_date: availableDates(await repo.getSettings(), nowJakarta())[0], slot_id: "s_pagi", payment_method: "qris" }, null);
    check(dropOrder.ok && dropOrder.data.address === "Apartemen Uji, lobi Tower A, Jl. Boulevard 1 · Tower B unit 12-05" && dropOrder.data.area_name.startsWith("Titik antar"), "an order to a shared drop point goes to the building, with the customer's unit added");
    check(dropOrder.ok && dropOrder.data.delivery_fee === (dropOrder.data.subtotal_est >= (await repo.getSettings()).free_delivery_retail ? 0 : 5000), "a drop point charges its own (lower) fee below the free-delivery threshold");
    await repo.upsertArea({ id: "a_drop_test", name: "Titik antar: Apartemen Uji", fee: 5000, is_active: false, sort: 9, drop_address: "Apartemen Uji, lobi Tower A, Jl. Boulevard 1" });
  }
  // ---------- market intelligence: parsers on real responses saved 22 Dec 2026, link suggestions, signals, runner ----------
  {
    const fs = require("node:fs");
    const FIX = path.join(__dirname, "fixtures/intel");
    const fx = (n) => JSON.parse(fs.readFileSync(path.join(FIX, `${n}.json`), "utf8"));
    const P = await jiti.import("../src/lib/intel/pipp.ts");
    const H = await jiti.import("../src/lib/intel/pihps.ts");
    const K = await jiti.import("../src/lib/intel/sp2kp.ts");
    const { rupiahNumber, IntelFetchError } = await jiti.import("../src/lib/intel/http.ts");
    process.env.PIHPS_ENABLED = "1"; // Bank Indonesia is off in production (checked further down); its parsers stay covered here
    const { suggestLinks } = await jiti.import("../src/lib/intel/links.ts");
    const G = await jiti.import("../src/lib/intel/signals.ts");
    const { intelSeriesId } = await jiti.import("../src/lib/intel/sources.ts");
    const now = "2026-12-22T12:00:00.000Z";

    check(rupiahNumber("40,300") === 40300 && rupiahNumber("40.300") === 40300 && rupiahNumber(27774) === 27774 && rupiahNumber("abc") === null && rupiahNumber("-5") === null && rupiahNumber("0") === null, "rupiah text parses with either thousands mark and refuses anything else");
    check(P.pippAsOf("Bulanan", "2026-12-22") === "2026-12-01" && P.pippAsOf("Mingguan", "2026-12-22") === "2026-12-21" && P.pippAsOf("Mingguan", "2026-12-20") === "2026-12-14" && P.pippAsOf("Harian", "2026-12-22") === "2026-12-22", "PIPP figures are filed under the day, the Monday of the week, or the first of the month");
    const nat = P.parseNational(fx("pipp-national-daily"), "Harian", "2026-12-22", now);
    const kakap = nat.series.find((x) => x.latin_name === "Lutjanus spp");
    check(nat.series.length === fx("pipp-national-daily").data.length && kakap && nat.obs.find((o) => o.series_id === kakap.id).value === 44000 && kakap.level === "landing" && kakap.data_class === "official" && kakap.unit === "Rp/kg", "PIPP national: one landing series per species, with its price, level, kind and unit");
    const ports = P.parsePorts(fx("pipp-port-monthly-10373"), { key: "10373", name: "Kakap merah", latin: "Lutjanus spp" }, "Bulanan", "2026-12-22", now);
    check(ports.series.length === 17 && ports.series.every((x) => x.region_kind === "port" && x.cadence === "monthly") && ports.obs.every((o) => o.as_of === "2026-12-01"), "PIPP per port: 17 ports reported kakap merah this month, filed under the month");
    const places = P.parsePortPlaces(fx("pipp-ports"), now);
    check(places.length === 25 && places.every((p) => p.lat > -15 && p.lat < 10 && p.lng > 90 && p.lng < 145 && p.kind === "port"), "PIPP ports become map places with coordinates inside Indonesia");
    const vol = P.parseVolume(fx("pipp-volume"), "2026-12-22", now);
    check(vol.series.length === 2 && vol.obs.every((o) => o.as_of <= "2026-12-22" && o.value > 0) && vol.obs.some((o) => o.as_of === "2025-01-01"), "PIPP landing volume and value: two monthly series, no future months");
    const pihps = H.parsePihps(fx("pihps-com7-producer"), H.PIHPS_COMMODITIES[0], "producer", now);
    const natP = pihps.series.find((x) => x.region_kind === "national");
    check(natP && pihps.obs.some((o) => o.series_id === natP.id && o.as_of === "2026-12-21" && o.value === 27700) && pihps.series.filter((x) => x.region_kind === "province").length >= 30, "PIHPS: the national producer price for chicken (Rp27,700 on 21 Dec) and one series per province");
    const sp = K.parseSp2kp(fx("sp2kp-30"), K.SP2KP_VARIANTS[0], now);
    check(sp.series.length === 1 && sp.obs.length > 5 && sp.obs.every((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.as_of) && o.value > 10000), "SP2KP: kembung consumer price by date");
    let threw = 0;
    for (const f of [() => P.parseNational({}, "Harian", "2026-12-22", now), () => H.parsePihps({ data: null }, H.PIHPS_COMMODITIES[0], "producer", now), () => K.parseSp2kp({ status: "error" }, K.SP2KP_VARIANTS[0], now), () => P.parseVolume({}, "2026-12-22", now)]) { try { f(); } catch (e) { if (e instanceof IntelFetchError) threw++; } }
    check(threw === 4, "a changed response shape stops the task with a readable error instead of saving numbers");

    const species = [{ key: "10373", name: "Kakap merah", latin: "Lutjanus spp" }, { key: "126", name: "Kerapu tutul", latin: "Epinephelus coioides" }, { key: "2", name: "Kembung lelaki", latin: "Rastrelliger kanagurta" }, { key: "999", name: "Bambangan", latin: "Lutjanus malabaricus" }];
    const sug = (p) => suggestLinks(p, species).map((l) => `${l.source_id}:${l.commodity_key}`).join(",");
    check(sug({ id: "a", name: "Kakap Merah", slug: "", category_id: "c_ikan", scientific_name: "Lutjanus malabaricus" }) === "pipp:999", "exact species is preferred to the genus line");
    check(sug({ id: "a", name: "Kakap Merah", slug: "", category_id: "c_ikan", scientific_name: "Lutjanus argentimaculatus" }) === "pipp:10373", "without an exact species, the genus line (Lutjanus spp) is suggested");
    check(sug({ id: "a", name: "Kembung", slug: "", category_id: "c_ikan", scientific_name: "Rastrelliger kanagurta" }) === "pipp:2,sp2kp:30", "kembung links to its landing price and to the SP2KP consumer price");
    check(sug({ id: "a", name: "Ayam Potong Segar", slug: "", category_id: "c_ayam", scientific_name: null }) === "sp2kp:27,pihps:com_7" && sug({ id: "a", name: "Sayap Ayam Beku", slug: "", category_id: "c_ayam", scientific_name: null }) === "", "fresh chicken links to broiler meat at SP2KP (and PIHPS while on); frozen wings get no suggestion");
    check(sug({ id: "a", name: "Telur Ayam Negeri", slug: "", category_id: "c_telur", scientific_name: null }) === "sp2kp:25,pihps:com_10" && sug({ id: "a", name: "Telur Bebek", slug: "", category_id: "c_telur", scientific_name: null }) === "" && sug({ id: "a", name: "Udang Vaname", slug: "", category_id: "c_udang", scientific_name: "Litopenaeus vannamei" }) === "", "ayam negeri eggs link to PIHPS eggs; duck eggs and farmed vannamei get none");

    // signals
    const today = "2026-12-22";
    const S = (o) => ({ source_id: "pipp", commodity_key: "10373", name: "Kakap merah", latin_name: null, level: "landing", region_kind: "national", region_code: "id", region_name: "Indonesia", unit: "Rp/kg", cadence: "daily", data_class: "official", source_url: "https://pipp.kkp.go.id/", ...o, id: intelSeriesId(o.source_id ?? "pipp", o.commodity_key ?? "10373", o.level ?? "landing", o.region_kind ?? "national", o.region_code ?? "id", o.cadence ?? "daily") });
    const daily = (sid, n, v, last, lastDate = today) => [...Array.from({ length: n }, (_, i) => ({ series_id: sid, as_of: addDays(lastDate, -(n - i)), value: v, fetched_at: now })), { series_id: sid, as_of: lastDate, value: last, fetched_at: now }];
    const base = { today, products: [{ id: "p_kakap", name: "Kakap Merah", category_id: "c_ikan" }], links: new Map([["p_kakap", [{ product_id: "p_kakap", source_id: "pipp", commodity_key: "10373", label: "" }]]]), purchases: [], demand: [], transportPerKg: 2000 };
    const land = S({});
    const run = (o) => G.computeSignals({ ...base, series: [land], obs: [], ...o });
    check(run({ obs: daily(land.id, 20, 50000, 42500) }).signals.some((x) => x.kind === "price_move" && x.tone === "opportunity" && x.title.includes("turun 15%")), "a landing price 15% under its 4-week median is a buying opportunity");
    check(run({ obs: daily(land.id, 20, 50000, 52000) }).signals.length === 0, "a 4% move is within the normal range for landings (no signal)");
    check(run({ obs: daily(land.id, 20, 50000, 40000, addDays(today, -6)) }).signals.length === 0, "a stale price never makes a signal");
    const few = run({ obs: daily(land.id, 5, 50000, 40000) });
    check(few.signals.length === 0 && few.notes.some((n) => n.includes("belum punya")), "too little history: no signal, and the page says why");
    check(run({ obs: daily(land.id, 20, 50000, 40000) }).signals[0].confidence === "medium" && run({ obs: daily(land.id, 10, 50000, 40000) }).signals[0].confidence === "low", "confidence depends on how much history the median rests on");

    // own cost against Jakarta wholesale (chicken), and the producer-to-Jakarta spread
    const chickenLinks = new Map([["p_ayam", [{ product_id: "p_ayam", source_id: "pihps", commodity_key: "com_7", label: "" }]]]);
    const dki = S({ source_id: "pihps", commodity_key: "com_7", name: "Daging ayam ras segar", level: "wholesale", region_kind: "province", region_code: "dki-jakarta", region_name: "DKI Jakarta" });
    const jatim = S({ source_id: "pihps", commodity_key: "com_7", name: "Daging ayam ras segar", level: "producer", region_kind: "province", region_code: "jawa-timur", region_name: "Jawa Timur" });
    const buy = (d, qty, cost) => ({ id: "x" + d, delivery_date: d, product_id: "p_ayam", kind: "purchase", qty, unit: "kg", total_cost: cost, supplier: "", note: "", created_at: now });
    const chick = (o) => G.computeSignals({ ...base, products: [{ id: "p_ayam", name: "Ayam Potong Segar", category_id: "c_ayam" }], links: chickenLinks, series: [dki, jatim], obs: [{ series_id: dki.id, as_of: today, value: 34000, fetched_at: now }, { series_id: jatim.id, as_of: today, value: 24000, fetched_at: now }], ...o });
    const c1 = chick({ purchases: [buy(addDays(today, -2), 10, 400000), buy(addDays(today, -1), 10, 400000)] });
    check(c1.signals.some((x) => x.kind === "own_cost" && x.tone === "warning" && x.values[0].data_class === "internal" && x.values[0].value === 40000), "paying Rp40,000/kg against Rp34,000 Jakarta wholesale is flagged, with the own cost marked as an internal record");
    check(c1.signals.some((x) => x.id === "spread:com_7" && x.values.some((v) => v.data_class === "estimate" && v.value === 8000)), "Jawa Timur producer Rp24,000 against Jakarta wholesale Rp34,000 less Rp2,000 transport: an Rp8,000/kg spread, labelled an estimate");
    check(!chick({ transportPerKg: 9000 }).signals.some((x) => x.kind === "spread"), "with a higher transport cost the spread disappears");

    // ports in Java against the national monthly average, with outliers dropped
    const natM = S({ cadence: "monthly" });
    const port = (code, name, v) => [S({ region_kind: "port", region_code: code, region_name: name, cadence: "monthly" }), v];
    const ps = [port("a", "PP Kluwut, Jawa Tengah", 30000), port("b", "PPN Kejawanan, Jawa Barat", 45000), port("e", "PPN Brondong, Jawa Timur", 50000), port("c", "PP Lhok, Aceh", 60000), port("d", "PP Salah, Jawa Timur", 500)];
    const portRun = G.computeSignals({ ...base, series: [natM, ...ps.map((x) => x[0])], obs: [{ series_id: natM.id, as_of: "2026-12-01", value: 50000, fetched_at: now }, ...ps.map(([s, v]) => ({ series_id: s.id, as_of: "2026-12-01", value: v, fetched_at: now }))] });
    const pSig = portRun.signals.find((x) => x.id === "ports:10373");
    check(pSig && pSig.values[0].value === 30000 && pSig.values[1].value === 45000 && pSig.title.includes("33%"), "the cheapest Java port, 33% under the Java median, is shown; a Rp500 data slip is ignored");
    const fewJava = G.computeSignals({ ...base, series: [natM, ...ps.slice(0, 2).map((x) => x[0])], obs: [{ series_id: natM.id, as_of: "2026-12-01", value: 50000, fetched_at: now }, ...ps.slice(0, 2).map(([s, v]) => ({ series_id: s.id, as_of: "2026-12-01", value: v, fetched_at: now }))] });
    check(!fewJava.signals.some((x) => x.kind === "spread"), "fewer than three Java ports reporting: no port signal");

    // demand
    const dem = (from, n, qty) => Array.from({ length: n }, (_, i) => ({ product_id: "p_kakap", date: addDays(today, -(from + i)), unit: "kg", qty, revenue: qty * 1000, orders: 1 }));
    check(run({ demand: [...dem(1, 6, 5), ...dem(30, 6, 3)] }).signals.some((x) => x.kind === "demand" && x.tone === "opportunity" && x.title.includes("naik 67%")), "demand up 67% over four weeks (6 orders) is shown, from internal records");
    check(!run({ demand: [...dem(1, 3, 5), ...dem(30, 6, 3)] }).signals.some((x) => x.kind === "demand"), "fewer than 5 orders: no demand signal");

    // phase 2: vessel arrivals, sea temperature, monthly history, seasonal helpers, supplier directory
    const arr = P.parseArrivals(fx("pipp-arrivals"), "2026-12-22", now);
    check(arr.series.length === 1 && arr.series[0].level === "vessel_arrivals" && arr.obs.length === 24 && arr.obs.find((o) => o.as_of === "2025-01-01").value === 12569, "PIPP vessel arrivals: 24 months, 12,569 arrivals in January 2025");
    check(P.parseArrivals(fx("pipp-arrivals"), "2026-06-15", now).obs.every((o) => o.as_of <= "2026-06-15"), "months after today are not saved");
    const O = await jiti.import("../src/lib/intel/oisst.ts");
    const sst = O.parseSst(fx("oisst-grid"), now);
    check(sst.id === "sst" && /^\d{4}-\d{2}-\d{2}$/.test(sst.as_of) && sst.data.points.length > 150 && sst.data.points.length < 240 && sst.data.points.every((p) => p.sst > 20 && p.sst < 35 && p.lat >= -12 && p.lat <= 8), `sea temperature grid: ${sst.data.points.length} sea cells, land cells dropped`);
    let sstThrew = false; try { O.parseSst({ table: { columnNames: ["time"], rows: [] } }, now); } catch (e) { sstThrew = e instanceof IntelFetchError; }
    check(sstThrew, "a sea temperature response without the temperature column is refused");
    const pm = H.parsePihpsMonthly(fx("pihps-monthly"), "producer", "2026-12-22", now);
    check(pm.series.length === 2 && pm.series.every((x) => x.cadence === "monthly" && x.region_kind === "national") && pm.obs.some((o) => o.series_id === pm.series[0].id && o.as_of === "2025-01-01" && o.value === 28500) && pm.obs.length === 72, "PIHPS monthly: 36 months each for chicken and eggs, one series per commodity (not per category)");
    const SE = await jiti.import("../src/lib/intel/season.ts");
    const tbl = SE.byMonth([{ as_of: "2025-01-01", value: 10 }, { as_of: "2025-03-01", value: 30 }, { as_of: "2026-01-01", value: 12 }]);
    check(tbl[2025][0] === 10 && tbl[2025][1] === null && tbl[2025][2] === 30 && tbl[2026][0] === 12, "values are laid out by calendar month per year");
    const mm = SE.monthlyMean([...Array.from({ length: 12 }, (_, i) => ({ as_of: `2026-11-${String(i + 1).padStart(2, "0")}`, value: 100 + i })), { as_of: "2026-12-01", value: 500 }]);
    check(mm.length === 1 && mm[0].as_of === "2026-11-01" && mm[0].value === 106, "a monthly mean needs at least 10 daily values (a single day does not make a month)");
    check(SE.impliedPrice([{ as_of: "2026-01-01", value: 1000 }, { as_of: "2026-02-01", value: 0 }], [{ as_of: "2026-01-01", value: 25000000 }, { as_of: "2026-02-01", value: 5 }])[0].value === 25000 && SE.impliedPrice([{ as_of: "2026-02-01", value: 0 }], [{ as_of: "2026-02-01", value: 5 }]).length === 0, "implied landing price = value / volume, skipping months without volume");
    const full = { 2026: [5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7, 0.5] };
    const ex = SE.extremes(full, 2026, { year: 2026, month: 11 });
    check(ex.low.month === 4 && ex.high.month === 10 && SE.extremes({ 2026: [1, 2, null, null, null, null, null, null, null, null, null, null] }, 2026) === null, "lowest and highest month leave out the running month, and need at least 6 months");

    const SU = await jiti.import("../src/lib/intel/suppliers.ts");
    const bad = (i) => { const r = SU.cleanSupplier({ name: "UD Laut Jaya", kind: "nelayan", status: "prospect", ...i }); return r.ok ? null : r.error; };
    check(bad({ name: "A" }) && bad({ kind: "x" }) && bad({ status: "x" }) && bad({ lat: "-6.1" }) && bad({ lat: "-6.1", lng: "20" }) && bad({ phone: "abc" }) && bad({}) === null, "supplier form: name, kind, status, both coordinates inside Indonesia, and a plausible phone are checked");
    const cs = SU.cleanSupplier({ name: "  UD Laut Jaya ", kind: "nelayan", status: "active", lat: "-6,105", lng: "106.803", website: "lautjaya.co.id", phone: "0812 3456 789" });
    check(cs.ok && cs.data.name === "UD Laut Jaya" && cs.data.lat === -6.105 && cs.data.website === "https://lautjaya.co.id" && cs.data.origin === "manual", "supplier form: trims, accepts a decimal comma and adds https to a site");
    const mk = (d, sup, pid, qty, cost, unit = "kg") => ({ id: "x", delivery_date: d, product_id: pid, kind: "purchase", qty, unit, total_cost: cost, supplier: sup, note: "", created_at: now });
    const st = SU.supplierStats([mk("2026-12-01", "UD Laut Jaya", "p_kakap", 10, 800000), mk("2026-12-10", "ud laut jaya ", "p_kakap", 10, 900000), mk("2026-12-11", "Pak Ali", "p_telur", 5, 100000, "tray")], [{ id: "d", supplier: "UD Laut Jaya", kind: "halal", number: "", valid_until: "2026-11-30", file_path: "", file_name: "", mime: "application/pdf", created_at: now }], "2026-12-22");
    const lj = st.get("ud laut jaya");
    check(lj.purchases === 2 && lj.kg === 20 && lj.last === "2026-12-10" && lj.products[0].avg === 85000 && lj.docs[0].expired === true && st.get("pak ali").kg === 0, "supplier records: purchases are matched by name regardless of case, average cost per kg, expired certificate flagged");
    check(JSON.stringify(SU.missingSuppliers([{ name: "UD LAUT JAYA" }], st, ["UD Laut Jaya", "Pak Ali", "pak ali", ""]).map((m) => m.name)) === '["Pak Ali"]', "names used in purchases but missing from the directory are suggested once");
    const s1 = await repo.saveIntelSupplier(cs.data);
    const dup = await repo.saveIntelSupplier({ ...cs.data, name: "ud laut jaya" });
    const upd = await repo.saveIntelSupplier({ ...cs.data, id: s1.data.id, status: "trial" });
    check(s1.ok && !dup.ok && upd.ok && upd.data.status === "trial" && (await repo.listIntelSuppliers()).length === 1 && (await repo.deleteIntelSupplier(s1.data.id)).ok && (await repo.listIntelSuppliers()).length === 0, "directory: add, refuse a duplicate name, change, delete");

    // phase 3: strategic foods, trade by HS code, reference prices, CSV
    const food = H.parsePihpsFood(fx("pihps-food"), "2026-12-22", now);
    const beras = food.series.find((x) => x.commodity_key === "cat_1");
    const berasObs = food.obs.filter((o) => o.series_id === beras.id);
    check(food.series.length === 10 && beras.name === "Beras" && beras.cadence === "monthly" && beras.level === "retail_traditional" && berasObs.length === 36 && berasObs.find((o) => o.as_of === "2026-11-01").value === 16500 && berasObs.find((o) => o.as_of === "2025-12-01").value === 15750, "PIHPS foods: ten strategic foods, 36 months each (rice Rp16,500 in November 2026)");
    let foodBad = false; try { H.parsePihpsFood({ data: [{ level: 1, name: "Beras", "Nov 2026": "16,500" }] }, "2026-12-22", now); } catch (e) { foodBad = e instanceof IntelFetchError; }
    check(foodBad, "PIHPS foods: an answer with most foods missing is refused, not half-saved");
    const EC = await jiti.import("../src/lib/intel/economy.ts");
    const ft = EC.foodTable(food.series, food.obs, "2026-12-22");
    const fr = ft.rows.find((r) => r.key === "cat_1");
    const at = (d) => berasObs.find((o) => o.as_of === d).value;
    check(ft.month === "2026-11-01" && fr.value === 16500 && fr.running === 16600 && Math.abs(fr.mom - (16500 / at("2026-10-01") - 1)) < 1e-9 && Math.abs(fr.yoy - (16500 / at("2025-11-01") - 1)) < 1e-9 && ft.compared === 10 && ft.rose === ft.rows.filter((r) => r.yoy > 0).length && (() => { const y = ft.rows.map((r) => r.yoy).sort((a, b) => a - b); return Math.abs(ft.medianYoy - (y[4] + y[5]) / 2) < 1e-9 && ft.medianYoy < ft.rows.reduce((a, r) => a + r.yoy, 0) / 10; })(), "food table: the latest complete month, its change on the month and on the year, the running month kept apart, and a median that chillies do not dominate");
    check(EC.foodTable(food.series.slice(0, 3), food.obs, "2026-12-22").medianYoy === null, "the median change is not shown for fewer than five foods");
    const CT = await jiti.import("../src/lib/intel/comtrade.ts");
    const tr = CT.parseTrade(fx("comtrade"), now);
    const shrimp24 = tr.find((r) => r.period === "2024" && r.flow === "X" && r.hs === "0306");
    check(tr.length === 48 && shrimp24.value_usd === 1367772722 && shrimp24.net_kg === 169478803 && shrimp24.partner === "Dunia" && tr.find((r) => r.period === "2024" && r.hs === "03" && r.flow === "X").net_kg === null, "Comtrade: 16 rows a year for three years; crustacean exports 2024 = US$1.37 billion, 169 thousand tonnes; a zero weight is kept as unknown");
    check(CT.parseTrade({ data: [{ ...fx("comtrade").data[0], reporterCode: 458 }, { ...fx("comtrade").data[0], cmdCode: "9999" }, { ...fx("comtrade").data[0], primaryValue: null }] }, now).length === 0, "Comtrade: another country, an unknown code or a missing value is dropped");
    let ctBad = false; try { CT.parseTrade({ statusCode: 429, message: "Rate limit is exceeded." }, now); } catch (e) { ctBad = e instanceof IntelFetchError; }
    check(ctBad, "Comtrade: a rate-limit answer is an error, not an empty year");
    const tt = EC.tradeTable(tr);
    const tl = tt.find((l) => l.hs === "0306" && l.flow === "X");
    check(tt.length === 16 && tl.years.map((y) => y.period).join() === "2023,2024,2025" && Math.abs(tl.yoy - (tl.years[2].value_usd / 1367772722 - 1)) < 1e-9 && tl.yoy > 0.1 && tl.yoy < 0.12 && Math.abs(tl.years[1].unit - 1367772722 / 169478803) < 1e-9 && tt.find((l) => l.hs === "03" && l.flow === "X").years[1].unit === null, "trade table: years in order, change of the latest year, US$ per kg only where a weight exists");
    check(EC.tradeTable(tr.filter((r) => r.period !== "2024")).every((l) => l.yoy === null && l.years.length === 2), "no year-on-year change across a gap in the years");
    const refs = await repo.listIntelReferences();
    const eggFloor = refs.find((r) => r.id === "ref_telur_produsen");
    check(refs.length === 3 && eggFloor.value === 26500 && eggFloor.kind === "floor" && refs.find((r) => r.id === "ref_ayam_konsumen").value === 40000 && refs.every((r) => r.regulation.includes("No. 6 Tahun 2024") && r.source_url.startsWith("https://")), "three reference prices from Perbadan 6/2024 come pre-filled, each with its regulation and link");
    const rt = EC.referenceTable(refs, (r) => (r.id === "ref_telur_produsen" ? { value: 23850, as_of: "2026-12-22" } : r.id === "ref_ayam_konsumen" ? { value: 39850, as_of: "2026-12-22" } : null));
    check(rt.find((x) => x.ref.id === "ref_telur_produsen").breach && Math.abs(rt.find((x) => x.ref.id === "ref_telur_produsen").gap + 0.1) < 1e-9 && !rt.find((x) => x.ref.id === "ref_ayam_konsumen").breach && rt.find((x) => x.ref.id === "ref_telur_konsumen").market === null && EC.referenceTable(refs, () => ({ value: 20000, as_of: "2026-12-01", stale: true })).every((x) => x.market === 20000 && x.stale && x.gap === null && !x.breach), "reference table: a producer price under its floor is a breach, a consumer price under its ceiling is not; no market price or an out-of-date one gets no verdict");
    const eggSeries = S({ source_id: "pihps", commodity_key: "com_10", name: "Telur ayam ras", level: "producer" });
    const refRun = (v, d = today) => G.computeSignals({ ...base, series: [eggSeries], obs: [{ series_id: eggSeries.id, as_of: d, value: v, fetched_at: now }], references: refs }).signals.filter((x) => x.kind === "reference");
    const below = refRun(23850);
    check(below.length === 1 && below[0].tone === "opportunity" && below[0].title.includes("di bawah harga acuan") && below[0].values.length === 2 && below[0].values[1].value === 26500 && below[0].values[1].url.startsWith("https://peraturan"), "eggs 10% under the producer reference price: a buying signal that shows both numbers and the regulation");
    check(refRun(26000).length === 0 && refRun(27500).length === 0 && refRun(23850, addDays(today, -6)).length === 0, "within 3% of the reference, above a floor, or stale: no reference signal");
    const eggRetail = S({ source_id: "pihps", commodity_key: "com_10", name: "Telur ayam ras", level: "retail_traditional" });
    const above = G.computeSignals({ ...base, series: [eggRetail], obs: [{ series_id: eggRetail.id, as_of: today, value: 31500, fetched_at: now }], references: refs }).signals.filter((x) => x.kind === "reference");
    check(above.length === 1 && above[0].tone === "warning" && above[0].title.includes("di atas harga acuan"), "eggs 5% over the consumer reference price: a warning");
    const nr = await repo.saveIntelReference({ name: "Uji", kind: "ceiling", value: 50000, unit: "Rp/kg", source_id: "sp2kp", commodity_key: "30", level: "consumer", regulation: "", source_url: "", valid_from: null, note: "" });
    check(nr.ok && (await repo.saveIntelReference({ ...nr.data, value: 52000 })).data.value === 52000 && (await repo.listIntelReferences()).length === 4 && (await repo.deleteIntelReference(nr.data.id)).ok && !(await repo.deleteIntelReference(nr.data.id)).ok && (await repo.listIntelReferences()).length === 3, "reference prices: add, change, delete");
    check(EC.csvCell("=SUM(A1)") === "'=SUM(A1)" && EC.csvCell("+62812") === "'+62812" && EC.csvCell(-5) === "-5" && EC.csvCell('PT "Laut", Jaya') === '"PT ""Laut"", Jaya"' && EC.csvCell(null) === "" && EC.csv(["a", "b"], [[1, "x\ny"]]) === 'a,b\r\n1,"x\ny"\r\n', "CSV: text that a spreadsheet would run as a formula is made inert, quotes and line breaks are escaped, numbers stay numbers");

    // phase 4: projections scored on real history, alert rules, weekly summary
    {
    const FC = await jiti.import("../src/lib/intel/forecast.ts");
    const AL = await jiti.import("../src/lib/intel/alerts.ts");
    const D = { cadence: "daily" };
    const kem = K.parseSp2kp(fx("sp2kp-30"), K.SP2KP_VARIANTS[0], now).obs;
    const pk = FC.project(D, kem, "2026-12-22");
    check(kem.length === 480 && pk.ok && pk.p.last.v === 45118 && pk.p.target === "2026-12-29" && pk.p.tests > 200 && pk.p.low < 45118 && pk.p.high > 45118 && pk.p.error < 0.02 && pk.p.direction === "flat", `projection on two years of real kembung prices: a range around today's price from ${pk.ok && pk.p.tests} held-out trials, and no direction claimed`);
    check(pk.ok && (pk.p.method === "naive" ? pk.p.skill === 0 && pk.p.value === 45118 : pk.p.skill >= FC.MIN_SKILL), "a method replaces 'the price stays the same' only when it beat it on days it was not chosen on");
    const yearRows = fx("pihps-year-national");
    const toObs = (row) => Object.entries(row).filter(([k]) => /^\d\d\/\d\d\/\d{4}$/.test(k)).map(([k, v]) => ({ as_of: `${k.slice(6)}-${k.slice(3, 5)}-${k.slice(0, 2)}`, value: rupiahNumber(v) })).filter((o) => o.value).sort((a, b) => a.as_of.localeCompare(b.as_of));
    let inside = 0, tried = 0, wrongDir = 0;
    for (const row of Object.values(yearRows)) {
      const o = toObs(row);
      for (let cut = o.length - 60; cut < o.length - 5; cut++) { const r = FC.project(D, o.slice(0, cut + 1), o[cut].as_of); if (!r.ok) continue; tried++; const actual = o[cut + 5].value; if (actual >= r.p.low && actual <= r.p.high) inside++; if (r.p.direction !== "flat" && (r.p.direction === "up") !== (actual > r.p.last.v)) wrongDir++; }
    }
    check(tried === 220 && inside / tried >= 0.7 && inside / tried <= 0.95 && wrongDir <= 5, `on a year of real chicken and egg prices the 8-in-10 range held ${inside} of ${tried} times, and a wrong direction was called ${wrongDir} times`);
    const rnd = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const synth = (n, step, noise, seed) => { const r = rnd(seed); let v = 40000; return Array.from({ length: n }, (_, i) => { v = v * (1 + step + (r() - 0.5) * noise); return { as_of: addDays("2026-12-22", -(n - 1 - i)), value: Math.round(v) }; }); };
    const rising = FC.project(D, synth(200, 0.004, 0.002, 7), "2026-12-22");
    check(rising.ok && rising.p.method !== "naive" && rising.p.skill > 0.5 && rising.p.direction === "up" && rising.p.directionHits / rising.p.directionCalls > 0.9 && rising.p.low > rising.p.last.v, "a price that climbs steadily is projected up, by a method that proved itself on held-out days");
    const thin = FC.project(D, synth(110, 0.004, 0.002, 7), "2026-12-22");
    check(thin.ok && thin.p.method !== "naive" && thin.p.low > thin.p.last.v && thin.p.tests < FC.MIN_DIRECTION_TESTS && thin.p.direction === "flat", `the same climb with only ${thin.ok && thin.p.tests} held-out days gets a projection but no direction: too few trials to tell a pattern from one rising stretch`);
    check([pk, rising, thin, ...Object.values(yearRows).map((row) => FC.project(D, toObs(row), "2026-12-23"))].every((r) => r.ok && r.p.low <= r.p.value && r.p.value <= r.p.high), "a projected value always lies inside its own range");
    const walks = [11, 12, 13, 14, 15, 16].map((seed) => FC.project(D, synth(200, 0, 0.03, seed), "2026-12-22"));
    check(walks.every((w) => w.ok) && walks.filter((w) => w.p.direction !== "flat").length === 0, "a price that wanders with no pattern gets a range but never a direction");
    check(FC.project(D, kem.slice(-40), "2026-12-22").reason === "short" && FC.project(D, kem, "2026-12-30").reason === "stale" && FC.project(D, kem.filter((_, i) => (kem.length - 1 - i) % 5 === 0), "2026-12-22").reason === "gappy" && FC.project({ cadence: "monthly" }, kem, "2026-12-22").reason === "short", "no projection from too little, out-of-date or sparse history");
    const lbk = FC.lookBack(D, kem, "2026-12-22");
    check(lbk && lbk.actual === 45118 && lbk.madeOn === "2026-12-15" && lbk.inside === (45118 >= lbk.low * 0.995 && 45118 <= lbk.high * 1.005) && FC.lookBack(D, kem, "2026-12-30") === null && FC.lookBack(D, [...kem.slice(0, -1), { as_of: "2026-12-22", value: Math.round(lbk.high * 1.003) }], "2026-12-22").inside && !FC.lookBack(D, [...kem.slice(0, -1), { as_of: "2026-12-22", value: Math.round(lbk.high * 1.02) }], "2026-12-22").inside, "last week's range is compared with what the price did; a few rupiah past the edge is not called unusual");
    const rec = FC.nextMonthRecord(berasObs, "2026-12-22");
    check(rec.steps.length === 2 && rec.steps[0].from === "2024-12" && rec.steps[1].to === "2026-01" && Math.abs(rec.steps[1].change - (at("2026-01-01") / at("2025-12-01") - 1)) < 1e-9 && rec.up + rec.down <= 2, "the month-to-month record lists each earlier year, and nothing for the year still running");
    const kemSeries = S({ source_id: "sp2kp", commodity_key: "30", name: "Ikan kembung", level: "consumer" });
    const ck = (rule, o = kem, t = "2026-12-22") => AL.checkRule(rule, kemSeries, o, t);
    check(ck({ kind: "above", threshold: 45000, window_days: 7 }).condition && !ck({ kind: "above", threshold: 46000, window_days: 7 }).condition && ck({ kind: "below", threshold: 45118, window_days: 7 }).condition && !ck({ kind: "below", threshold: 45000, window_days: 7 }).condition, "alert: a price at or past its limit, on the latest value");
    const jump = [...kem.slice(0, -1), { as_of: "2026-12-22", value: 49000 }];
    const mv = ck({ kind: "move", threshold: 5, window_days: 7 }, jump);
    check(mv.condition && mv.title.includes("naik") && mv.body.includes("15 Des") && !ck({ kind: "move", threshold: 5, window_days: 7 }).condition && ck({ kind: "move", threshold: 5, window_days: 7 }, jump.slice(-3)) === null, "alert: a move of 5% in 7 days, measured from the value a week earlier; no verdict without that value");
    const ex = ck({ kind: "extreme", threshold: null, window_days: 90 }, jump);
    check(ex.condition && ex.title.includes("tertinggi dalam 90 hari") && !ck({ kind: "extreme", threshold: null, window_days: 90 }, [...kem.slice(0, -1), { as_of: "2026-12-22", value: Math.max(...kem.slice(-60).map((o) => o.value)) }]).condition, "alert: a new high in 90 days (a tie is not a new high)");
    const un = ck({ kind: "unusual", threshold: null, window_days: 7 }, jump);
    check(un.condition && un.title.includes("di luar rentang") && ck({ kind: "unusual", threshold: null, window_days: 7 }).condition === !lbk.inside, "alert: a move outside the range projected a week earlier");
    check(ck({ kind: "above", threshold: 1000, window_days: 7 }, kem, "2026-12-30") === null, "alert: an out-of-date price gives no verdict");
    await repo.upsertIntelSeries([kemSeries]);
    await repo.upsertIntelObservations(kem.map((o) => ({ ...o, series_id: kemSeries.id })));
    const rule1 = (await repo.saveIntelAlertRule({ series_id: kemSeries.id, kind: "above", threshold: 45000, window_days: 7 })).data;
    const off = (await repo.saveIntelAlertRule({ series_id: kemSeries.id, kind: "below", threshold: 99999, window_days: 7 })).data;
    await repo.updateIntelAlertRule(off.id, { active: false });
    const a1 = await AL.runAlerts(repo, "2026-12-22"), a2 = await AL.runAlerts(repo, "2026-12-22");
    check(a1.fired.length === 1 && a1.checked === 1 && a1.fired[0].title.includes("Rp45.118") && a1.fired[0].sent === false && a2.fired.length === 0 && (await repo.listIntelAlertRules()).find((r) => r.id === rule1.id).armed === false, "an alert fires once when its condition becomes true, not again on the next check, and a switched-off rule is not checked");
    await repo.upsertIntelObservations([{ series_id: kemSeries.id, as_of: "2026-12-23", value: 44000, fetched_at: now }]);
    const a3 = await AL.runAlerts(repo, "2026-12-23");
    await repo.upsertIntelObservations([{ series_id: kemSeries.id, as_of: "2026-12-24", value: 46000, fetched_at: now }]);
    const a4 = await AL.runAlerts(repo, "2026-12-24");
    check(a3.fired.length === 0 && a4.fired.length === 1 && (await repo.listIntelAlertEvents("2026-12-01")).length === 2 && (await repo.listIntelAlertEvents("2026-12-24")).length === 1, "the alert is armed again once the price drops back, and fires on the next crossing");
    check((await repo.addIntelAlertEvents([{ rule_id: rule1.id, series_id: kemSeries.id, fired_on: "2026-12-24", title: "x", body: "", value: 1, as_of: "2026-12-24", sent: false }])).length === 0 && !(await repo.saveIntelAlertRule({ series_id: "nope", kind: "above", threshold: 1, window_days: 7 })).ok && (await repo.deleteIntelAlertRule(rule1.id)).ok && (await repo.listIntelAlertEvents("2026-12-01")).every((e) => e.rule_id === null) && (await repo.deleteIntelAlertRule(off.id)).ok, "one event per rule per day; a rule needs a known price; removing a rule keeps its history");
    const wk = AL.weeklySummary({ today: "2026-12-22", series: [kemSeries], obs: jump.map((o) => ({ ...o, series_id: kemSeries.id })), events: [{ title: "Uji peringatan", fired_on: "2026-12-20" }, { title: "Lama", fired_on: "2026-12-01" }] });
    check(wk.moves.length === 1 && wk.text.includes("Ikan kembung") && wk.text.includes("naik") && wk.text.includes("Uji peringatan") && !wk.text.includes("Lama") && AL.weeklySummary({ today: "2026-12-22", series: [kemSeries], obs: kem.map((o) => ({ ...o, series_id: kemSeries.id })), events: [] }).text.includes("Harga tenang"), "weekly summary: the largest move, this week's alerts only, and a plain line for a quiet week");
    const projSig = (o) => G.computeSignals({ ...base, today: "2026-12-22", products: [{ id: "p_kem", name: "Kembung", category_id: "c_ikan" }], links: new Map([["p_kem", [{ product_id: "p_kem", source_id: "sp2kp", commodity_key: "30", label: "" }]]]), series: [kemSeries], obs: o.map((x) => ({ ...x, series_id: kemSeries.id, fetched_at: now })) }).signals.filter((x) => x.kind === "projection");
    const ps = projSig(synth(200, 0.004, 0.002, 7));
    check(ps.length === 1 && ps[0].confidence === "low" && ps[0].tone === "warning" && ps[0].values[1].data_class === "projection" && ps[0].body.includes("bukan kepastian") && projSig(kem).length === 0 && projSig(synth(200, 0, 0.03, 11)).length === 0, "a projection becomes a signal only when it calls a direction; it is marked low confidence and labelled a projection");
    }

    // the runner, on the saved responses (no network)
    const RUN = await jiti.import("../src/lib/intel/run.ts");
    process.env.INTEL_FIXTURES_DIR = FIX;
    const r1 = await RUN.runIntel(repo, { budgetMs: 60000 });
    check(r1.remaining === 0 && r1.done.length >= 14 && r1.done.every((d) => d.status === "ok"), `the daily collection runs every task on saved responses (${r1.done.length} tasks)`);
    const r2 = await RUN.runIntel(repo, { budgetMs: 60000 });
    check(r2.done.length === 0 && r2.remaining === 0, "a task that worked today is not repeated");
    check((await RUN.runIntel(repo, { budgetMs: 60000, force: true })).done.length >= r1.done.length - 8, "force repeats today's tasks (the monthly history and trade only on Mondays)");
    check((await repo.listIntelTrade()).length === 48 && (await repo.listIntelSeries({ source_id: "pihps", commodity_keys: ["cat_1", "cat_10"] })).length === 2 && r1.done.some((d) => d.task === "pihps:food:monthly") && r1.done.filter((d) => d.task.startsWith("comtrade:")).length === 3, "the collection also stores trade by HS code and the ten strategic foods");
    const vol2 = await RUN.ingestVolume(repo, fx("pipp-volume"));
    check((await repo.listIntelSeries({ source_id: "pihps" })).filter((x) => x.cadence === "monthly" && x.commodity_key.startsWith("com_")).length === 8, "the monthly history is collected for all four market levels, not only the first");
    check((await repo.getIntelLayer("sst")).data.points.length > 150 && (await repo.listIntelSeries({ source_id: "pipp" })).some((x) => x.level === "vessel_arrivals") && (await repo.listIntelSeries({ source_id: "pihps" })).some((x) => x.cadence === "monthly"), "the collection also stores the sea temperature layer, vessel arrivals and the monthly history");
    check(vol2.done[0].status === "ok" && vol2.done[0].rows > 20, "the slow monthly volume feed is accepted when handed over by the scheduled function");
    // production: Bank Indonesia off (its site refuses automated requests), chicken, eggs and foods from Kemendag
    {
      delete process.env.PIHPS_ENABLED;
      const E = await jiti.import("../src/lib/intel/economy.ts"), SEA = await jiti.import("../src/lib/intel/season.ts");
      check(sug({ id: "a", name: "Ayam Potong Segar", slug: "", category_id: "c_ayam", scientific_name: null }) === "sp2kp:27" && sug({ id: "a", name: "Telur Ayam Negeri", slug: "", category_id: "c_telur", scientific_name: null }) === "sp2kp:25" && sug({ id: "a", name: "Kembung", slug: "", category_id: "c_ikan", scientific_name: "Rastrelliger kanagurta" }) === "pipp:2,sp2kp:30", "with Bank Indonesia off, chicken and eggs link to Kemendag's prices only");
      let dup = 0;
      const strict = { ...repo, upsertIntelObservations: async (rows) => { const k = rows.map((r) => `${r.series_id}|${r.as_of}`); if (new Set(k).size !== k.length) { dup++; throw new Error("ON CONFLICT DO UPDATE command cannot affect row a second time"); } return repo.upsertIntelObservations(rows); } };
      const off = await RUN.runIntel(strict, { budgetMs: 60000, force: true });
      check(!off.done.some((d) => d.task.startsWith("pihps:")) && off.done.filter((d) => d.task.startsWith("sp2kp:")).length === 12 && off.done.every((d) => d.status === "ok"), "with Bank Indonesia off nothing is asked of it, and Kemendag's twelve prices are collected");
      const twice = P.parsePorts(fx("pipp-port-2"), { key: "2", name: "Kembung", latin: null }, "Bulanan", today, now).obs.filter((o) => o.series_id.includes("masami"));
      check(twice.length === 4 && off.done.some((d) => d.task === "pipp:port:2:monthly") && dup === 0, "a port that KKP lists four times is saved once, so the database does not refuse the batch");
      const sp27 = K.parseSp2kp(fx("sp2kp-27"), K.SP2KP_VARIANTS.find((v) => v.key === "27"), now), oil = K.parseSp2kp(fx("sp2kp-17"), K.SP2KP_FOODS.find((v) => v.key === "17"), now);
      check(sp27.obs.length === 482 && sp27.obs.at(-1).value === 39393 && sp27.series[0].name === "Daging ayam ras" && sp27.series[0].unit === "Rp/kg" && oil.series[0].unit === "Rp/liter" && oil.obs.at(-1).value === 22729, "Kemendag: chicken Rp39,393/kg on 28 Dec with two years of history; cooking oil is per litre");
      const fs2 = K.SP2KP_FOODS.map((v) => K.parseSp2kp(fx(`sp2kp-${v.key}`), v, now));
      const ft2 = E.foodTable(fs2.map((x) => x.series[0]), fs2.flatMap((x) => SEA.monthlyMean(x.obs).map((o) => ({ ...o, series_id: x.series[0].id, fetched_at: now }))), "2026-12-29");
      const nov = sp27.obs.filter((o) => o.as_of.startsWith("2026-11")).map((o) => o.value);
      check(ft2.month === "2026-11-01" && ft2.compared === 10 && ft2.medianYoy !== null && ft2.rows.find((r) => r.key === "27").value === Math.round(nov.reduce((x, y) => x + y, 0) / nov.length) && ft2.rows.find((r) => r.key === "17").unit === "Rp/liter", "ten foods: the last complete month is the mean of its daily prices, compared with a year earlier");
      const moved = refs.map((r) => E.comparableRef(r, false));
      check(moved.find((r) => r.id === "ref_ayam_konsumen").commodity_key === "27" && moved.find((r) => r.id === "ref_telur_konsumen").source_id === "sp2kp" && moved.find((r) => r.id === "ref_telur_produsen").source_id === "pihps" && refs.every((r) => E.comparableRef(r, true) === r), "consumer reference prices are compared with Kemendag's prices; the producer one has no stand-in and gets no verdict");
      const { fetchJson } = await jiti.import("../src/lib/intel/http.ts");
      const realFetch = globalThis.fetch, dir = process.env.INTEL_FIXTURES_DIR; delete process.env.INTEL_FIXTURES_DIR;
      globalThis.fetch = async () => new Response("<html>Bank Indonesia Akses Ditolak URL yang Anda minta ditolak.</html>", { status: 200 });
      let refused = ""; try { await fetchJson("https://example.test/", { fixture: "x" }); } catch (e) { refused = e.message; }
      globalThis.fetch = realFetch; process.env.INTEL_FIXTURES_DIR = dir;
      check(refused === "sumber menolak akses otomatis", "a refusal page is reported as a refusal, not as a changed format");
    }
    process.env.INTEL_FIXTURES_DIR = path.join(__dirname, "fixtures/does-not-exist");
    const f1 = await RUN.runIntel(repo, { budgetMs: 60000, force: true });
    await RUN.runIntel(repo, { budgetMs: 60000 }); await RUN.runIntel(repo, { budgetMs: 60000 });
    const f4 = await RUN.runIntel(repo, { budgetMs: 60000 });
    check(f1.done.every((d) => d.status === "error" && d.error) && f4.done.length === 0, `a failing source is tried ${RUN.MAX_ATTEMPTS} times a day, then left for tomorrow`);
    delete process.env.INTEL_FIXTURES_DIR;

    // BPS connection: parsers on the shapes of BPS's published API description; the runner chain; the key stays out of errors
    {
      const B = await jiti.import("../src/lib/intel/bps.ts");
      delete process.env.BPS_API_KEY;
      const noKey = B.bpsKey();
      process.env.BPS_API_KEY = "abc/../etc"; const badKey = B.bpsKey();
      process.env.BPS_API_KEY = "0123456789abcdef0123456789abcdef";
      check(noKey === null && badKey === null && B.bpsKey() === "0123456789abcdef0123456789abcdef" && !r1.done.some((d) => d.task.startsWith("bps:")), "BPS is off without a key (no task runs), and a key that is not a plain token is refused");
      const li = B.parseList(fx("bps-list-model-indicators-domain-0000"));
      const ind = B.parseIndicators(li.rows);
      check(li.pages === 1 && ind.length === 2 && ind[0].title === "Inflasi" && ind[0].value === 2.8 && ind[0].unit === "Persen" && ind[0].source === "Survei Harga Konsumen" && ind[0].period === null && ind[1].value === 5.02 && B.parseIndicators([{ title: "Inflasi", value: 2.8, unit: "Persen", period: "November 2026" }])[0].period === "November 2026", "BPS indicators: title, value, unit and source; a value written with a comma is read; an indicator without a value is left out; a period is kept when BPS gives one");
      let keyErr = "", shapeErr = false;
      try { B.parseList({ status: "Error", code: "KEY_MISSING", message: "Invalid API KEY" }); } catch (e) { keyErr = e instanceof IntelFetchError ? e.message : ""; }
      try { B.parseList({ status: "OK", data: [] }); } catch (e) { shapeErr = e instanceof IntelFetchError; }
      check(keyErr.includes("Invalid API KEY") && shapeErr && B.parseList({ status: "Error", "data-availability": "not-available", data: [{ page: 1, pages: 0, per_page: 25, count: 0, total: 0 }, []] }).rows.length === 0, "BPS lists: a refused key and a changed shape are errors; 'nothing found' is an empty list");
      const doc = B.parseData(fx("bps-doc-example-data"), now);
      check(doc.var_id === 145 && doc.unit === "Persen" && doc.rows.length === 1 && doc.rows[0].value === 83.68 && doc.rows[0].region === "INDONESIA" && doc.rows[0].item === "Listrik PLN" && doc.rows[0].period === "2000" && doc.rows[0].part === "", "BPS data: the documented example decodes to 83.68 for Indonesia, Listrik PLN, 2000");
      const tab = B.parseData(fx("bps-list-model-data-domain-0000-var-145-th-101-100"), now);
      const pv = B.pivot(tab);
      check(tab.rows.length === 6 && pv.columns.join() === "2000,2001" && pv.rows.length === 2 && pv.rows[0].label === "Laut" && pv.rows[0].values.join() === "4000000.5,4100000" && pv.hidden === 0 && B.pivot({ ...tab, rows: tab.rows.filter((r) => r.region !== "INDONESIA") }).rows[0].label === "DKI JAKARTA · Laut", "BPS table: every region, item and year is decoded; the layout shows the national rows when there are any");
      const noItems = B.parseData({ status: "OK", var: [{ val: 7, label: "Produksi", unit: "Ton", subj: "Peternakan" }], vervar: [{ val: 9999, label: "INDONESIA" }], tahun: [{ val: 120, label: "2020" }], datacontent: { "9999701200": 12.5, "garbage": 1 } }, now);
      check(noItems.rows.length === 1 && noItems.rows[0].value === 12.5 && noItems.rows[0].item === "", "BPS data: a table without items or parts of a year is read with id 0, and unknown keys are ignored");
      const vars = B.parseVariables(B.parseList(fx("bps-list-model-var-domain-0000")).rows, 56);
      check(vars.length === 3 && B.pickVariables(vars).join() === "145" && B.pickVariables(Array.from({ length: 9 }, (_, i) => ({ var_id: i + 1, title: `Produksi ${i}`, unit: "", subject: "x", sub_id: i < 6 ? 1 : 2 }))).join() === "1,2,3,4,7,8,9", "BPS tables followed: titles that start with 'Produksi', at most four per subject");
      process.env.INTEL_FIXTURES_DIR = FIX;
      const b1 = await RUN.runIntel(repo, { budgetMs: 60000 });
      const bps = b1.done.filter((d) => d.task.startsWith("bps:"));
      const cat = (await repo.getIntelLayer("bps-catalogue")).data, tabs = (await repo.getIntelLayer("bps-tables")).data.tables;
      check(bps.map((d) => d.task).sort().join() === "bps:indicators,bps:subjects,bps:table:145,bps:vars:24,bps:vars:56" && bps.every((d) => d.status === "ok") && cat.subjects.map((x) => x.title).join() === "Perikanan,Peternakan" && cat.checked.length === 2 && cat.picked.join() === "145" && tabs.length === 1 && tabs[0].rows.length === 6 && (await repo.getIntelLayer("bps-indicators")).data.items.length === 2, "with a key, one collection walks the chain: indicators, subjects, the tables of each subject, then the numbers of each chosen table");
      const b2 = await RUN.runIntel(repo, { budgetMs: 60000 });
      check(!b2.done.some((d) => d.task.startsWith("bps:")) || new Date(`${today}T00:00:00Z`).getUTCDay() === 1, "BPS lists already stored are not asked for again the same day");
      process.env.INTEL_FIXTURES_DIR = path.join(__dirname, "fixtures/does-not-exist");
      const b3 = await RUN.runIntel(repo, { budgetMs: 60000, force: true });
      const logged = await repo.listIntelFetches(today);
      check(b3.done.filter((d) => d.task.startsWith("bps:")).every((d) => d.status === "error") && !JSON.stringify([b3, logged]).includes("0123456789abcdef0123456789abcdef"), "a failing BPS call is logged without the key");
      delete process.env.INTEL_FIXTURES_DIR; delete process.env.BPS_API_KEY;
    }
    check(!(await repo.setIntelLinks("p_does_not_exist", [])).ok && (await repo.setIntelLinks("p_kakap", [{ product_id: "p_kakap", source_id: "pipp", commodity_key: "10373", label: "Kakap merah" }])).ok && (await repo.listIntelLinks()).some((l) => l.product_id === "p_kakap"), "links are saved per product; an unknown product is refused");
  }

  console.log(fails ? `\n${fails} FAILURES` : `\nALL RULES CHECKS PASSED (${oks})`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
