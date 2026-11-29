# Dipasaria — Audit Round 2 and Value Features

**Date:** 23 November 2026 · **Scope:** storefront PWA, household and restaurant accounts, checkout, QRIS gateway, WhatsApp notifications, standing orders, back-office, Supabase schema and SQL functions, backups, deployment · **Branch:** `claude/amazing-cori-ggmx09`

The first audit (`docs/audit-report.md`, 15 November) closed the launch blockers. Since then six large features were added: bot protection, payment deadlines, QRIS with automatic confirmation, WhatsApp notifications, daily backups and household accounts. This round audits the platform as it now stands, fixes what was found, and adds seven features chosen for clear customer or business value.

---

## 1. Summary

**Verdict:** the platform is sound and ready for a supervised launch. The new features all go through the same server-side rules as before:
- prices, stock and slot capacity are enforced in the database;
- every table has row-level security;
- secrets are never exposed to the browser.

The defects found were concentrated in the newest code: the interaction between the payment gateway, payment deadlines and the expiry job, and the backup check. None was visible in normal use; each would have surfaced as a confusing money or stock problem in the first weeks of real orders.

| Severity | Found | Fixed | Remaining |
|---|---|---|---|
| High | 7 | 7 | 0 |
| Medium | 13 | 13 | 0 |
| Low | 12 | 12 | 0 |
| **Total** | **32** | **32** | **0** |

Four items cannot be fixed in code and are listed in section 4.2: live Midtrans, Meta and Supabase verification, the placeholder bank account, and IP-based rate limits behind mobile carrier NAT.

**Features added (section 5):** substitution preference at checkout, delivery mode with COD cash count, a two-hour freshness guarantee with photo claims, "Kabari saya" restock alerts, a dawn buying log with actual margin and shrinkage, "Lengkapi masakan" recipe completion in the cart, and automated tests on every change (CI).

**Tests:** every suite passes after the changes (section 7). The main browser suite grew from 65 to 80 checks; the SQL suite gained two sections (21 and 22).

---

## 2. How the audit was done

| Method | What it covered |
|---|---|
| Two independent code reviews | One on the SQL functions and data integrity (11 findings), one on the application, payments and security (15 findings). Each finding was reproduced before it was fixed. |
| Runtime crawl | All 98 routes in Indonesian and English, desktop and 360 px phone: HTTP status, console errors, broken images, sideways scrolling, heading order. Clean. |
| Accessibility | axe-core on every page. Two issues: gold eyebrow labels on dark cards below AA contrast, and a recipe card heading level. Both fixed. |
| Static checks | TypeScript strict and ESLint (configured this round; it had never actually run). 13 warnings found and fixed; now 0. |
| Regression run | Build, SQL, backup, main browser suite, Midtrans suite, WhatsApp suite. The regression run itself found the two remaining issues: B1 and a stale test expectation. |

---

## 3. Findings

Severity is judged by business impact: **High** means money, stock or a customer's ability to order is affected; **Medium** means a real but contained problem; **Low** means hygiene, accuracy or polish.

### 3.1 Payments and the payment deadline

| # | Sev. | Finding | Impact | Fix |
|---|---|---|---|---|
| P1 | High | `record_gateway_payment` treated a gateway result without an amount as a match | A malformed or partial notification could mark an order paid without the amount being checked | A missing amount counts as a mismatch; a missing status is rejected; the order row is locked first |
| P2 | High | The expiry job cancelled unpaid orders without first asking Midtrans about open QR codes | A customer who paid in the last minute could have the order cancelled and the stock released | Pending QRs are synced with Midtrans before expiry; an order with a live QR is never expired; QRs are withdrawn at Midtrans after cancellation |
| P3 | High | A Midtrans outage (5xx) was read as "not paid" | During an outage, paid orders looked unpaid and could expire | Outages are errors: the webhook answers 503, so Midtrans retries later |
| P4 | Medium | A new QR could be issued minutes before the payment deadline | The customer pays, then the order expires underneath them | No QR is issued within 7 minutes of the deadline; the page asks the customer to contact the shop instead |
| P5 | Medium | A second QR for the same order reused the payment id | Midtrans rejects a reused id, so the customer could not get a fresh QR | Payment ids carry a random suffix |
| P6 | Medium | "I have paid" was offered for gateway QRIS orders | It set a manual "awaiting confirmation" status that the gateway never clears | Hidden and refused on the server for gateway QRIS; the gateway confirms on its own |
| P7 | Medium | Lock order in `record_gateway_payment` differed from other functions | Possible deadlock between a webhook and an admin action | Locks the order before the payment row, like every other function |
| P8 | Low | The QRIS status poll answered for any order code | Needless load and a small information leak | Only orders that have a QR payment are served; poll rate-limited |

### 3.2 Orders, stock and weighing

| # | Sev. | Finding | Impact | Fix |
|---|---|---|---|---|
| O1 | High | Cut-off time written as "20.00" (the Indonesian way) broke checkout | One natural typo in Settings stops all orders | Settings accepts "20.00" and stores "20:00"; the database rejects any other format; migration 009 converts existing values |
| O2 | Medium | Cancelling returned stock even for items that never reserved stock | Stock counts drift upward after cancellations | Each order line records whether stock was taken (`stock_reserved`); only those are returned |
| O3 | Medium | An order could be re-weighed after the customer reported payment | The bill changes after the customer has already transferred | Weighing is blocked while payment is awaiting confirmation |
| O4 | Medium | No database checks on prices, discount, promo percentage, stock or fees | A slip (negative price, 150% discount) is saved and applied | Ten integrity constraints added; promo codes unique regardless of case |
| O5 | Medium | Standing orders could be placed twice after a crash mid-run | A restaurant receives a duplicate delivery | Each standing order and date has its own idempotency key; stale claims are retried after 10 minutes |
| O6 | Medium | Saving the delivery address after an order could fail and show an error | The customer thinks the order failed and orders again | The order is confirmed first; the address save cannot fail the order |
| O7 | Low | Standing-order fields (weekdays, lines, notes) and status were not validated | Odd values reach the database | Validated and trimmed |
| O8 | Low | Order lines were locked in arbitrary order | Rare deadlock between two simultaneous orders for the same products | Lines are processed in a fixed order |

### 3.3 Accounts, sign-in and abuse protection

| # | Sev. | Finding | Impact | Fix |
|---|---|---|---|---|
| A1 | High | Five wrong restaurant access codes locked the account, even for the right code | Anyone could lock a restaurant out of ordering | The right code always works; wrong guesses past the limit are refused; a lock prevents racing attempts |
| A2 | Medium | Requesting a new sign-in code reset the wrong-code counter | Unlimited guesses at a 6-digit code | The counter covers the last 15 minutes regardless of new codes |
| A3 | Medium | "+62 0812…" became "620812…" | The same customer splits into two accounts and cannot find past orders | Normalised in the app and the database; migration 009 repairs stored numbers |
| A4 | Medium | The order-lookup limit counted per IP only | Behind mobile carrier NAT, many customers share one IP and block each other | Counted per order code and phone pair; the client IP header is configurable |
| A5 | Low | Regenerating an access code did not end existing sessions (demo adapter) | An old device stays signed in | Sessions are revoked, as in the Supabase adapter |
| A6 | Low | A customer profile save rewrote the WhatsApp consent date | The consent record (UU PDP) loses its original date | The date changes only when consent changes |

### 3.4 Operations and reliability

| # | Sev. | Finding | Impact | Fix |
|---|---|---|---|---|
| B1 | High | The backup check (`verify.sh`) could report a failed restore as verified | The nightly "backup verified" message could be wrong exactly when it matters | The error check no longer uses `grep -q` under `pipefail`; the test now really proves a bad restore fails. Found by this round's regression run |
| B2 | High | Re-running `seed.sql`, as the upgrade notes said, overwrote prices, stock, settings and the bank account | One upgrade step wipes live prices and the bank account | Seed inserts only missing rows; upgrade notes updated |
| B3 | Medium | The expiry job ran inside page requests and the WhatsApp follow-up blocked the response | Slow admin and tracking pages at peak | Background mode on customer pages; follow-up after the response |
| B4 | Low | Orders cancelled by pg_cron sent no WhatsApp notice | The customer is not told the order was cancelled | Auto-cancelled orders from the last 24 hours are notified by the next job run |
| B5 | Low | The setup check did not cover migrations 007–009 | A half-migrated database shows "Baik" | Checks every migration up to 010 |
| B6 | Low | Browser errors were pushed to the owner's alert chat | Noise from customers' browser extensions | Browser errors are logged but not alerted |
| B7 | Low | No indexes on the cleanup columns of four log tables | Cleanup slows as the tables grow | Indexes added |
| B8 | Low | ESLint was not configured; `next lint` stopped at a prompt | Code checks never ran | ESLint 9 configured, 0 warnings, runs in CI |

### 3.5 Interface and accessibility

| # | Sev. | Finding | Impact | Fix |
|---|---|---|---|---|
| U1 | Low | Gold eyebrow labels on dark cards below AA contrast | Hard to read in sunlight | Lighter gold on dark surfaces |
| U2 | Low | A recipe card heading skipped a level | Screen readers announce a broken outline | Heading level passed in by the page |

---

## 4. Prioritised fix list

### 4.1 Fixed in this round, in order of business impact

1. **B1, B2:** backups and upgrades can no longer lose or misreport data.
2. **P1–P3:** paid orders are never cancelled or left unpaid because of the gateway.
3. **O1, A1:** a settings typo or a stranger cannot stop customers from ordering.
4. **O2, O3, O5, O6:** stock counts, bills and standing orders stay correct.
5. **P4–P7, A2–A4, O4, B3:** payments, sign-in and performance hardening.
6. Everything marked Low.

### 4.2 Remaining, which needs the owner

| Priority | Item | Action |
|---|---|---|
| 1 | Bank account still shows the placeholder `0000000000` | Back-office → Pengaturan, before the first real order |
| 2 | Midtrans, WhatsApp Cloud API and Supabase are tested against local stand-ins, not the live services | One test order with real payment and messages after go-live (README "Go live", step 6) |
| 3 | Three new WhatsApp templates need Meta approval | Create them from `docs/whatsapp-templates.md`; until approved, those messages appear under WhatsApp → manual send |
| 4 | Rate limits behind mobile carrier NAT | Already per code where it matters; if a customer is blocked, set `CLIENT_IP_HEADER` to the header your host uses for the real client IP |

---

## 5. Features implemented

Each feature was chosen against three tests: a customer notices the benefit, the business can measure it, and it reuses what is already built (no new paid service).

| # | Feature | Area | Roadmap ref | Effort |
|---|---|---|---|---|
| F1 | Substitution preference at checkout | Customer experience, operations | N11 | 0.5 day |
| F2 | Delivery mode: delivered, failed delivery, COD cash count | Operations, reliability | N3 | 1.5 days |
| F3 | Two-hour freshness guarantee with photo claims | Value proposition, retention | N2 | 2 days |
| F4 | "Kabari saya" restock alerts | Retention, revenue | N11 | 1 day |
| F5 | Dawn buying log with actual margin and shrinkage | Operations | N1 | 1.5 days |
| F6 | "Lengkapi masakan" recipe completion in the cart | Average order value | new | 0.5 day |
| F7 | Tests on every change (CI) | Reliability | N0 | 0.5 day |

### F1. Substitution preference at checkout

- **Purpose:** at 04.30 a fish is sometimes not available in the size ordered. Today that means a WhatsApp call before dawn.
- **What it does:** checkout asks what to do if an item is short:
  - replace with a similar item at the same or lower price;
  - call me first (the default);
  - remove the item.
  The choice shows on the order, the route card and the packing sheet.
- **Customer benefit:** no early-morning call; the order arrives as they wanted.
- **Business benefit:** packing is not held up waiting for answers; fewer cancelled lines.
- **Requirements:** `orders.substitution` (migration 010), checkout field in both languages, shown in the back-office.
- **Measure:** share of orders with "similar" or "remove", meaning calls avoided.

### F2. Delivery mode with COD cash count

- **Purpose:** close the loop after "on the way". Before this, "delivered" and cash collected lived in the founder's memory.
- **What it does:** each card on **Rute & packing** has two buttons:
  - **Diterima:** who received it (for example "Satpam lobi") and the cash collected for COD. Cash equal to or above the total marks the order paid.
  - **Gagal antar:** the reason, saved as an internal note with the time.
  The route summary shows delivered count, COD collected and COD still due. The customer sees "Diterima 23 Nov, 21.49 WIB · Satpam lobi" on the order page and gets a WhatsApp message.
- **Customer benefit:** confirmation of who took the delivery, which ends "where is my order?" questions.
- **Business benefit:** cash is reconciled per route; the delivered time starts the guarantee window (F3); proof against disputes.
- **Requirements:** `mark_delivered` SQL function, `delivered_at`, `delivery_note`, `cod_collected`, the `delivered` WhatsApp template. The driver uses the admin login for now; a separate driver role belongs with staff roles (N5).
- **Measure:** COD shortfall per route (target zero); delivery confirmations per day.

### F3. Two-hour freshness guarantee with photo claims

- **Purpose:** the strongest answer to "why not buy from the market or a grocery app?" A generalist platform cannot promise freshness per fish; a principal trader who buys at the auction can.
- **What it does:** for two hours after delivery, the order page shows **Laporkan masalah**:
  - pick the items;
  - choose a reason (not fresh, wrong item, short weight, damaged, missing, other);
  - add up to three photos, shrunk on the phone (1280 px JPEG, at most about 500 KB each) so they upload on a weak connection.
  The owner decides on **Garansi** (replace, refund with amount, or decline with a reason). The customer sees the decision on the order page and by WhatsApp. The page tracks the cost of claims against a 1.5% of sales budget. The rules are enforced in the database: at most three claims per order, only items from that order, only within the window.
- **Customer benefit:** risk-free first order; a clear process instead of an awkward chat.
- **Business benefit:** a promise competitors cannot easily copy, and claims become data: which product, which supplier, what it cost.
- **Requirements:** `claims` table, `create_claim` and `resolve_claim` functions, photo upload limit of 3 MB per request, the `claim` WhatsApp template, rate limits.
- **Measure:** claim cost as a percentage of sales (shown on the page, budget 1.5%); repeat-order rate of customers who claimed against those who did not.
- **Next step:** state the guarantee on the product pages and the about page once the first month's numbers confirm the budget.

### F4. "Kabari saya" restock alerts

- **Purpose:** a sold-out product turns a visit into a lost sale. Fresh seafood sells out daily.
- **What it does:** a sold-out or unavailable product shows **Kabari saya** instead of the add button. A signed-in customer taps once; a guest enters a WhatsApp number. When the owner switches the product back on or adds stock, everyone waiting gets one WhatsApp message with a link, at most once per day per product. **Produk & stok** shows "N menunggu" next to each product.
- **Customer benefit:** no need to keep checking.
- **Business benefit:** recovers lost sales, and shows which products to buy more of tomorrow.
- **Requirements:** `stock_alerts` table, `restock` WhatsApp template (Meta may classify it as Marketing, which costs more per message), triggers in the availability and stock actions.
- **Measure:** alerts sent against orders for that product within 48 hours.

### F5. Dawn buying log with actual margin and shrinkage

- **Purpose:** the margin on the dashboard was an estimate from listed costs. At the auction, prices move every day, and unsold fish is the biggest hidden cost.
- **What it does:** on **Belanja subuh**, under each product, a short form logs what was bought (quantity, total paid, supplier), what was left over, and what was thrown away. The page then shows today's:
  - sales net of discount, and amount paid;
  - actual cost (logged), plus estimated cost for anything not logged;
  - real margin;
  - a shrinkage table.
  **Laporan** compares purchases with sales per day.
- **Customer benefit:** indirect, through better buying and steadier prices.
- **Business benefit:** the founder sees real margin per day and per product, which suppliers are reliable, and how much fish is wasted.
- **Requirements:** `purchases` table, purchase actions, summary on the buying list and report.
- **Measure:** shrinkage as a share of purchase cost; gap between estimated and actual margin.

### F6. "Lengkapi masakan" recipe completion

- **Purpose:** raise average order value with suggestions customers find useful rather than pushy.
- **What it does:** when the cart holds the main fish of one of the seven recipes, the cart offers the missing ingredients (spices, lime, sauces) at the recipe's quantities, with the total and **Tambah semua** in one tap. Up to two suggestions; only in-stock items; business-only variants only for business accounts.
- **Customer benefit:** one order covers the whole dish; no forgotten lime.
- **Business benefit:** higher order value, and more non-seafood lines, which have a better margin (the Gate B target).
- **Requirements:** none new; built from the recipe data already on the site, entirely in the browser.
- **Measure:** average order value and non-seafood share of orders containing a recipe's main fish, before and after.

### F7. Tests on every change (CI)

- **Purpose:** a solo founder cannot test by hand before every change. The test suites existed but ran only when someone remembered.
- **What it does:** `.github/workflows/ci.yml` runs on every push and pull request:
  - lint, type-check and build;
  - the SQL suite and the backup suite on PostgreSQL 16;
  - the three browser suites (main, Midtrans, WhatsApp).
  On failure, server logs and screenshots are attached to the run.
- **Benefit:** a broken checkout is caught before it reaches customers. GitHub Actions is free for this volume.
- **Requirements:** none; it starts working once this branch is merged into the main branch.

---

## 6. Recommended next

The order follows the five goals of the brief. Effort is development time; all use the existing stack and free tiers.

| Priority | Feature | Goal | Effort | Why now |
|---|---|---|---|---|
| 1 | **N7 Restaurant receivables:** statements, credit limits, ageing, contract prices | Revenue, operations | 7–9 days | Restaurants are the volume; they expect weekly terms, and unpaid invoices are the largest cash risk |
| 2 | **N9 Household weekly box:** subscribe to a weekly selection, skip or pause any week | Recurring revenue, retention | 3 days | Reuses the standing-order engine and household accounts already built |
| 3 | **N6 Found on Google and fast:** sitemap, product data, page caching, visit funnel | Growth | 3–4 days | Organic search is the cheapest channel; product data already exists |
| 4 | **N4 Bank transfer with automatic confirmation (virtual account) and refund records** | Operations | 3 days | Removes the last manual payment check; refund records pair with F3 |
| 5 | **N5 Staff roles, activity log, two-step admin login** | Reliability, operations | 4–5 days | Needed before the first helper or driver gets a login |
| 6 | **N10 Daily-catch broadcast and win-back messages** | Retention | 4–5 days | Uses opted-in contacts and F4's demand data |
| 7 | **N12 Ratings after delivery** | Value proposition | 2–3 days | Uses F2's delivered time; feeds social proof on product pages |
| 8 | **N14 Referral credit** | Growth | 4–5 days | After the guarantee and ratings give customers something to recommend |

What I would still not build, and why, is unchanged from `docs/roadmap-next.md` section 7 (native apps, live map tracking, marketplaces, a chatbot).

---

## 7. Test evidence

| Suite | Result |
|---|---|
| Build, TypeScript, ESLint | Pass; 0 lint warnings |
| SQL functions (`npm run test:sql`, PostgreSQL 16) | Pass, 22 sections. Section 21 covers every SQL fix in section 3; section 22 covers substitution, delivery, claims (window, item ownership, limits, decisions), stock alerts and purchases |
| Backups (`npm run test:backup`) | Pass; the non-empty-target case now genuinely fails as it should (B1) |
| Main browser suite (`scripts/test-e2e.cjs`) | **80 of 80** pass. New in this round: recipe completion, substitution from checkout to back-office, delivered with recipient note, customer sees delivery, photo claim, dashboard banner, refund decision seen by the customer, WhatsApp queue, buying log and summary, restock alert from request to message |
| Midtrans suite (`scripts/test-midtrans.cjs`) | **20 of 20** pass, including the new payment-id format, outage handling (503 to Midtrans) and the sync of open QRs before expiry |
| WhatsApp suite (`scripts/test-whatsapp.cjs`) | **19 of 19** pass with the three new message types in the settings |
| Crawl, 98 routes, ID and EN, desktop and phone | Clean |
| axe-core accessibility | Clean after U1 and U2 |

Screenshots of the new screens: `docs/screenshots/54-cart-recipe-complete-mobile.png` to `59-admin-buying-log-desktop.png`, and the existing set refreshed.

---

## 8. Owner setup steps

1. **Database:** in the Supabase SQL editor, run `supabase/migrations/009_integrity_fixes.sql`, then `010_value_features.sql`, then `supabase/schema.sql` again. Back-office → Sistem should read "Baik" on every line.
2. **WhatsApp templates:** create `dipasaria_pesanan_sampai`, `dipasaria_keputusan_garansi` and `dipasaria_stok_tersedia` in Meta Business Manager with the text in `docs/whatsapp-templates.md`. Then tick the three new events in Back-office → Pengaturan → WhatsApp if they are not already ticked.
3. **Bank account:** replace the placeholder in Back-office → Pengaturan.
4. **Scheduler:** keep the HTTP cron endpoint (`/api/cron/expire-unpaid`, with `CRON_SECRET`) as the main scheduler; pg_cron only cancels and cannot ask Midtrans about open QRs.
5. **CI:** merge this branch into the main branch; tests then run on every change, visible under the repository's Actions tab.
6. **Guarantee wording:** once you are comfortable with the 1.5% budget, mention "Garansi 2 jam" on the about page and in the first-order WhatsApp message.

---

## 9. Files changed (for the developer)

- **Database:**
  - `supabase/schema.sql`
  - `supabase/migrations/009_integrity_fixes.sql`, `010_value_features.sql`
  - `supabase/seed.sql` (regenerated)
  - `scripts/sql-tests.sql` (sections 21 and 22)
- **Data layer:** `src/lib/data/{repo,memory,supabase}.ts`, `src/lib/types.ts`
- **Payments and jobs:**
  - `src/lib/payments/{midtrans,service}.ts`
  - `src/app/api/payments/midtrans/route.ts`
  - `src/lib/expiry.ts`, `src/lib/standing.ts`
- **Notifications:** `src/lib/notify/{templates,service}.ts`, `docs/whatsapp-templates.md`
- **Actions:**
  - `src/actions/{shop,admin,payments}.ts`
  - `src/actions/care.ts` (new: claims, restock alerts)
- **Storefront:**
  - new: `ClaimForm`, `StockAlert`, `RecipeComplete`
  - changed: `CheckoutForm`, `OrderTracking`, `CartView`, `ProductSheet`
- **Back-office:**
  - new page: `/admin/garansi`
  - new components: `DeliveryActions`, `ClaimDecision`, `PurchaseLog`
  - changed: route, buying list, report, dashboard, order detail, products, settings
- **Backups:** `scripts/backup/{verify,restore}.sh` (B1)
- **Tooling:**
  - `.github/workflows/ci.yml`
  - `eslint.config.mjs`
  - `scripts/test-e2e.cjs`, `scripts/test-midtrans.cjs`
  - `package.json` (lint script, ESLint and Playwright as dev dependencies)

---

## 10. Implemented after approval: restaurant receivables and contract prices (N7)

**Purpose:** control the cash restaurants owe on tempo, and give key accounts agreed prices without manual discounts. This was the first recommendation in section 6.

### What it does

| Part | For the owner | For the restaurant |
|---|---|---|
| **Invoices with due dates** | Every tempo order gets a due date when placed (delivery date plus 3 or 7 days). A printable invoice (faktur) is linked from each order. | Opens each invoice from the statement link; prints or saves it as PDF. |
| **Payments** | **Piutang → restaurant → Catat pembayaran**: amount, date, method, reference. The money settles the oldest-due invoices first, can cover several orders in one transfer, and keeps any overpayment as credit for the next invoice. A payment recorded by mistake can be deleted; the invoices it settled reopen. | Sees each payment on the statement. |
| **Ageing** | **Piutang** lists every restaurant by days past due (not yet due, 1–7, 8–14, 15–30, over 30 days), plus orders not yet delivered and the credit limit. The dashboard shows a banner when anything is past due. | Sees its balance, due dates and credit left on **Akun**. |
| **Credit control** | A credit limit per restaurant, and a grace period in **Pengaturan** (default 3 days). A tempo order is refused when an invoice is past due beyond the grace days, or when the order would take the balance over the limit. The database enforces this, with a lock so two orders at once cannot both slip under the limit. | Checkout shows the credit left, or why tempo is paused, before the order is submitted. Transfer, QRIS and COD stay available. |
| **Contract prices** | A price per restaurant and product size, with start and optional end dates, shown next to the wholesale price and margin. It replaces the wholesale price and the account discount for deliveries in that period. | Sees "Harga kontrak Anda" on the product and its contract prices on **Akun**. |
| **Statement** | **Rekening koran** for any period (opening balance, invoices, payments, closing balance), printable. **Kirim ringkasan tagihan via WhatsApp** sends the balance, the overdue amount and a signed link. | Opens the statement and invoices from the link without signing in. The link works for 45 days and shows only that restaurant. |

Standing orders paid on tempo follow the same rule. When a restaurant is over its limit or overdue, the evening run records the reason under **Pesanan rutin** and does not place the order.

### Customer and business benefits

- **The owner knows who owes what every morning**, in one screen, instead of reconciling WhatsApp chats against the bank app.
- **Late payers stop growing their balance automatically.** No awkward phone call is needed: checkout explains the reason and offers other payment methods.
- **Restaurants get documents their accountants expect** (invoice and statement) and agreed prices they can rely on.
- **How to measure:**
  - overdue receivables as a share of the total (shown on Piutang);
  - days sales outstanding (total receivables ÷ average daily tempo sales);
  - share of tempo invoices paid by their due date.

### How it works (for the developer)

- **Tables:**
  - `account_payments`;
  - `payment_allocations` (which payment settled which invoice);
  - `contract_prices`;
  - new columns `business_accounts.credit_limit`, `orders.due_date` and `settings.terms_grace_days` (migration `011_receivables.sql`).
- **SQL:**
  - `allocate_account_credit` matches oldest invoice first, oldest payment first. It also releases money matched to cancelled orders, or more than a re-weighed invoice needs.
  - `record_account_payment`, `delete_account_payment` and `account_exposure`.
  - `place_order` looks up contract prices and runs the credit check.
  - `weigh_order`, `set_order_status` (cancel) and `set_payment_status` keep allocations consistent.
- **App:**
  - `src/lib/receivables.ts`: ledger, ageing, credit check and statement as pure functions, shared by both adapters and every screen;
  - `src/lib/statementLink.ts`: HMAC-signed links;
  - `src/actions/receivables.ts`;
  - pages `/admin/piutang`, `/admin/piutang/[id]`, `/admin/piutang/[id]/rekening`, `/admin/pesanan/[id]/faktur`, `/tagihan/[token]` and `/tagihan/[token]/[code]`.

### Found and fixed while building it

**B9 (Medium):** the WhatsApp outbox's unique key treated messages without an order (back-in-stock alerts, now statements) as all different, because PostgreSQL treats NULLs as distinct. The same alert could be queued twice in production; demo mode was not affected. Fixed with a partial unique index; migration 011 removes existing duplicates first.

### Tests

- **SQL suite, section 23:**
  - contract price used and an expired one ignored;
  - due date;
  - the credit-limit refusal with the exact amount left;
  - a partial payment;
  - oldest invoice settled first;
  - overpayment kept as credit and used at the next order;
  - cancel returns the credit;
  - deleting a payment reopens the invoice;
  - overdue block and the grace days;
  - weighing, marking unpaid and re-weighing;
  - the new outbox key.
- **Main browser suite: 98 of 98** (18 new checks):
  - the overdue restaurant is flagged, and sees why on Akun and at checkout;
  - recording the payment lifts the hold, and a tempo order then goes through;
  - a lowered limit stops the next order at checkout;
  - a contract price added by the owner is visible to the restaurant;
  - the WhatsApp statement link opens on a phone without sideways scrolling, its invoice opens, and a tampered link is refused.
- **Screenshots:** `docs/screenshots/60-admin-receivables-desktop.png` to `64-statement-mobile.png`.

### Owner setup

1. Run `supabase/migrations/011_receivables.sql`, then `supabase/schema.sql` again.
2. Create the template `dipasaria_ringkasan_tagihan` from `docs/whatsapp-templates.md`. Until Meta approves it, the summary opens in WhatsApp with the text filled in, for you to send.
3. For each tempo restaurant: open **Piutang**, set a credit limit (start with about two weeks of its usual orders), and add any agreed contract prices.
4. From now on, record each transfer from a restaurant under **Piutang** rather than with "Tandai lunas" on each order. One entry settles several invoices.

---

## 11. Implemented after approval: household weekly box (N9)

**Purpose:** turn regular households into predictable weekly revenue, and give the owner steadier volume to buy for at dawn.

### What it does

| Step | What happens |
|---|---|
| **Subscribe** | A signed-in household opens **Akun → Kotak mingguan**, or taps **Langganan kotak ini tiap minggu** on any value box. It picks what goes in (a value box, a past order, the current cart, or any products), one delivery day, every week or every second week, a delivery slot, a saved address, and QRIS or transfer. The form shows the price per box, the delivery fee and the first delivery date. |
| **Two evenings before delivery (19.45)** | The evening run creates a normal order from the box, at that day's prices and stock. An item that is sold out is left out and named; the rest still goes. |
| **WhatsApp** | The customer gets the order with its total, the payment deadline and the link. The deadline is the order cut-off on the evening before delivery, so there is about a day to pay rather than two hours. The usual reminder goes out 30 minutes before the deadline. |
| **Not this week?** | Before the order exists: tap a date under "Pengiriman berikutnya" to skip it. After it exists: **Lewati minggu ini** on the order page cancels it while it is unpaid and before the cut-off. Either way the box stays active for the following weeks. |
| **Pause or stop** | One tap each, any time. No contract and no subscription fee. |
| **Unpaid twice in a row** | The box pauses itself, so it stops holding stock and a delivery slot every week. The customer sees why on the account page and can resume in one tap; the owner sees it under **Pesanan rutin** with a prepared WhatsApp message. A week the customer skipped does not count. |

Boxes with items sold by weight work like any such order: the estimate is shown, and the final invoice follows the dawn weighing.

### Customer and business benefits

- **Customer:** the weekly shop happens without re-ordering, there is time to pay, and skipping a week takes one tap. Subscribing to a value box also keeps the box's lower price.
- **Business:** recurring revenue that is visible in advance. **Pesanan rutin** shows active household boxes, their value per week, and how many will be created tonight, next to the restaurants' standing orders.
- **How to measure:**
  - active boxes and recurring value per week (shown on **Pesanan rutin**);
  - of the latest box orders, how many were paid, skipped by the customer, or cancelled unpaid (shown on the same card);
  - boxes paused for non-payment (also on that card).

### How it works (for the developer)

- **One engine for both.** A household box is a standing order owned by a customer instead of a restaurant. The table gains `customer_id`, `address_id`, `every_weeks`, `anchor_date` and `paused_reason`, with a constraint that exactly one owner is set (migration `012_weekly_box.sql`; `schema.sql` applies the same statements idempotently). Deleting a customer account deletes its boxes.
- **Rules in `src/lib/standing.ts`:**
  - `onSchedule` (weekly or every second week from the first delivery);
  - `validateBox` (one day, own address with an area, household products only, minimum order, QRIS or transfer);
  - `boxPayBy` (the deadline);
  - `boxSkippable`;
  - the two-unpaid rule.
- **The run.** For restaurants it prepares the run's date, as before. For households it prepares that date and the next one. The earlier date catches a box subscribed after the previous evening's run, or a missed run. Each box and date is claimed once, so the overlap never creates a second order.
- **Screens and actions:**
  - `src/components/shop/BoxPanel.tsx` and `src/actions/box.ts`;
  - the skip button in `OrderTracking`;
  - the household rows on `/admin/rutin`.
- **WhatsApp.** The approved `dipasaria_pesanan_rutin` template is reused, so there is nothing new to submit to Meta.
- **Protection.** At most three boxes per account. An address used by a box cannot be deleted until the box is changed.

### Tests

- **New rules test (`npm run test:rules`, 35 checks, also in CI).** It runs the engine directly on the demo data layer, which lets it cover several weeks in a second:
  - the two-weekly schedule;
  - the payment deadline in three situations;
  - who may skip and when;
  - box validation;
  - the order goes to the saved address at household prices;
  - no duplicate on a second run;
  - the two-day lead;
  - pause after two unpaid boxes, resume, and a skipped week not counting;
  - a removed address;
  - account deletion.
  It also checks the receivables ledger arithmetic from section 10.
- **SQL suite, section 24:** the one-owner constraint, the rhythm constraint, address removal and account deletion.
- **Main browser suite: 113 of 113** (15 new checks):
  - subscribe from a value box through sign-in and a first address;
  - change the rhythm;
  - the run creates the order;
  - the WhatsApp message carries total, deadline and skip;
  - the customer skips from the order page;
  - the address guard;
  - pause and resume.
- **Found by these runs and fixed (U3, Low):** the countdown strip in the header ("Pesan dalam … menit lagi") was computed once on the server and again in the browser. Whenever the minute ticked over in between, React reported a hydration error and re-rendered the page. It only happened before the cut-off, which is why earlier evening test runs never met it. The strip now tolerates the difference and refreshes right after loading.
- **Screenshots:** `docs/screenshots/65-weekly-box-mobile.png` to `67-weekly-box-order-mobile.png`.

### Owner setup

1. Run `supabase/migrations/012_weekly_box.sql`, then `supabase/schema.sql` again.
2. Nothing to create at Meta. Keep "Pesanan rutin dibuat" switched on in **Pengaturan → WhatsApp**.
3. The scheduled job (`/api/cron/standing-orders`, daily at 19.45 WIB) already exists; it now prepares household boxes too.
4. To promote it: the value-box pages and the "Rumah tangga" page now carry the offer. A first-box promo code (existing **Promo** screen) is the cheapest way to test demand.

### Not included, on purpose

- **Automatic charging** (card or e-wallet debit). Customers pay each box by QRIS or transfer. Auto-debit needs a recurring-payment product from the gateway and a refund flow; revisit when unpaid boxes become a measurable problem.
- **A subscriber discount.** The value boxes already carry the price advantage, and margin is thin. If you want one later, a promo code restricted to box orders is the smallest change.

---

## 12. Implemented after approval: found on Google, with lighter pages (N6)

**Purpose:** bring in customers who search ("beli kakap merah segar Jakarta", "supplier seafood restoran Jakarta", a recipe) at no cost per click, make pages lighter to download, and show where visitors drop off.

### What a crawl of the site showed before

| Finding | Before | After |
|---|---|---|
| `robots.txt` and `sitemap.xml` | Missing (404) | Both served; the sitemap lists 84 pages with product photos |
| Canonical address on indexable pages | 0 of 86 | All |
| Pages sharing the default description | 20 | 0 |
| Descriptions shorter than 70 characters | 13 | 0 |
| Product pages previewing with their own photo (WhatsApp, social, search) | 0 of 53 | 53 |
| Recipe, guide and breadcrumb data for Google | None | 7 recipes, 6 guides; breadcrumbs on every product, category, recipe and guide page |
| The bare address `/` | Temporary redirect (307) | Permanent (308) |
| Private pages (cart, checkout, account, order tracking, search results) | Indexable | Marked "do not index"; crawling blocked in `robots.txt` |
| Title, description and canonical address in the page head for ordinary browsers and Googlebot | Only on pages with fixed texts; product, category, recipe and guide pages delivered them late, in the body | Every page |
| Lighthouse search score, product page | 91 | 100 |
| Average HTML per page | 387 KB | 249 KB |
| HTML download (compressed): home / product / Kontak | 136 / 101 / 79 KB | 109 / 74 / 51 KB |
| Lighthouse speed score on a simulated slow phone: home / product | 85 / 86 | 87 / 87 (unchanged within run-to-run noise) |

### What was built

**For search engines**
- **Sitemap and robots.** `/sitemap.xml` is built from the live catalogue, so a new product appears without a deploy. `/robots.txt` admits search engines to the shop and guides and keeps them out of the back-office, carts, accounts, orders and statements.
- **A title and description per page, written for how people search.**
  - Products: "Kakap Merah – beli online, antar Jakarta", with a description that carries the English name, the starting price, the order cut-off and the delivery area.
  - Categories list their best-known products.
  - Each static page has its own text. The texts are in `src/lib/seo.ts` and next to each page.
- **One canonical address per page**, so sorted or filtered lists and links with tracking parameters never count as duplicates.
- **Structured data Google can show as rich results:**
  - Product: one offer per household size, with price in IDR and availability; per-kilogram pricing for items sold by weight. Restaurant-only products publish no price and so no product data.
  - Recipe: photo, time, servings, ingredients from the linked products, steps.
  - Article, on the guides.
  - Breadcrumbs.
  - The business itself (OnlineStore), with the WhatsApp number and Instagram account from **Pengaturan**. The placeholder number is never published.
- **Product feed for Google Merchant Center** at `/feeds/google.xml`: optional, for free listings in Google's Shopping tab.
- **Search Console verification** through the `GOOGLE_SITE_VERIFICATION` setting.
- **Metadata in the head, for everyone (found while measuring).** Next.js by default sends the title, description and canonical address late, in the page body, to ordinary browsers, and keeps them in the head only for a fixed list of crawlers that does not include Googlebot. Google can usually recover them by running the page's JavaScript, but a canonical address should not depend on that. One setting (`htmlLimitedBots` in `next.config.ts`) now puts them in the head of the first HTML for every visitor, and the search test checks it with an ordinary phone browser's identity.

**For speed**

What the measurements do and do not show: pages are lighter (the table above), but the lab speed score did not move. On a simulated slow phone the largest element still appears at about 4 seconds, which is governed by the hero photo and by the browser starting up the page, not by the HTML size. The caching below saves database round trips, which only exist on Supabase, so its effect could not be measured in demo mode; check the real figure in Vercel's Speed Insights after go-live.

- **The catalogue was being sent twice with every page** (75 KB each time): once for the cart drawer, and once more inside the built-in "page not found" screen that Next.js ships with each page. It is now sent once, without the descriptive texts the cart does not use. The "not found" screen uses a light frame; the footer seal became a cached file instead of 14 KB of inline drawing.
- **Catalogue reads are cached.** Settings, categories, products, delivery areas and slots are read from the database at most once a minute and shared by all visitors, instead of on every page view.
  - Anything that changes them clears the cache at once: a price, stock or availability edit; an order taking or returning stock; a settings change.
  - Changes made directly in the database appear within a minute.
  - Back-office screens that show costs or inactive products always read the database.

**For decisions: the visit funnel**
- **Laporan → Corong kunjungan** shows, for any period, how many visits reached each step (opened the shop, viewed a product, added to the cart, started checkout, placed an order), the conversion between steps, and the biggest drop.
- A second table lists the most-viewed products with how often they were added to the cart. A product that is viewed often but rarely added is flagged: check its price, photo or availability.
- It is first-party and anonymous: the browser reports each step once per visit (the order step from the "pesanan diterima" page), and only daily totals are stored. Sales figures are always read from the orders themselves, never from these counters. There is no cookie, no IP address, no visitor id and no third-party script. Crawlers and the owner's own visits are not counted. The privacy page says so.

### What was not done, and why

- **Whole-page caching.** Pages still render per request, because the header, prices and language depend on who is looking (restaurant account, language choice). Caching the data underneath gives most of the gain without that risk.
- **English pages in Google.** The language toggle is a preference on the same address, so search engines index the Indonesian site. That matches how the Jakarta market searches; separate English addresses would be a larger change.
- **Shipping and return details in the product data.** Delivery fees vary by area and order size, and the guarantee is counted in hours; publishing approximate figures to Google risks a mismatch with the site.

### Tests

- **New search test (`node scripts/test-seo.cjs`, 37 checks, in CI).** It reads the site as a search engine does:
  - robots and sitemap;
  - title, description and canonical address are in the head of the first HTML;
  - every page reachable from the home page: a unique title within 60 characters, a unique 70–160 character description, a self-referencing canonical address, one main heading, a preview image, valid structured data;
  - every indexable page is in the sitemap, and every sitemap entry loads;
  - Product, Recipe, Article and breadcrumb data are complete;
  - private pages are marked "do not index", and an unknown product answers 404;
  - the product feed;
  - a page-weight budget, so the duplicate catalogue cannot come back unnoticed.
- **SQL suite, section 25:** funnel counters.
- **Main browser suite: 116 of 116** (3 new checks), including the funnel end to end (one phone visit that places an order is counted once per step; the report shows 100% from visit to order). The existing checks that a price or availability edit shows in the shop immediately now also prove the cache is cleared on every change.

### Owner setup

1. Run `supabase/migrations/013_visit_funnel.sql`, then `supabase/schema.sql` again.
2. Set `NEXT_PUBLIC_SITE_URL` in Vercel to the real address (for example `https://dipasaria.com`) before going live: the sitemap, canonical links and structured data use it.
3. In **Pengaturan**, replace the placeholder WhatsApp number and fill in the Instagram account; both are published to Google with the business details.
4. **Google Search Console** (free, about ten minutes): add the site, choose "HTML tag" verification, put the code in `GOOGLE_SITE_VERIFICATION`, redeploy, then submit `/sitemap.xml`. Search Console then reports which pages are indexed and which searches bring visitors.
5. **Google Business Profile** (free): create a profile for Dipasaria as a delivery business serving Jakarta and Tangerang, with the same name, WhatsApp number and website. This is what puts the shop on Google Maps and in local results; it cannot be done from the website.
6. Optional: **Google Merchant Center** (free listings). Add `/feeds/google.xml` as a scheduled feed and set delivery fees there.

### How to measure

- Search Console: indexed pages, impressions and clicks per search term, rich-result reports for products and recipes.
- **Laporan → Corong kunjungan:** visits and conversion per step, week on week.
- Results in search take weeks, not days: expect product and recipe pages to start appearing two to six weeks after the sitemap is submitted.

---

## 13. Implemented after approval: retention metrics and ratings after delivery

**Purpose:** the first priority of `docs/strategic-assessment.md`. The platform measured cost well and customers poorly; these two features tell the owner whether customers come back and what they thought.

### Ratings after delivery

| Part | What it does |
|---|---|
| **Asking** | The "pesanan sudah diterima" WhatsApp message now also invites a rating. The order page shows **Bagaimana pesanan Anda?**: tap 1–5 stars for the order, optionally tap stars for a product that stood out, add a comment, send. A product only receives the stars the customer tapped for it; the overall score is never copied onto products (unless the order holds a single product). |
| **Who can rate** | Only the customer who placed the order (order code and WhatsApp number), once per order, within 14 days of delivery. The database enforces this. |
| **Low ratings** | One or two stars alerts the owner at once and shows on the dashboard. The customer is pointed to the guarantee report while its two-hour window is open, and to WhatsApp after that. |
| **Product pages** | A product shows its average and the number of ratings once it has three, on the page and in the product data sent to Google (which can show stars in search results). |
| **Back-office** | **Laporan → Penilaian pelanggan**: the average, the spread of stars, ratings of three stars or less with comment, product and a prepared WhatsApp reply, the lowest-rated products, and recent comments. The order page shows its rating. |

### Retention

**Laporan → Pelanggan kembali** covers the last 180 days. Households are identified by WhatsApp number, restaurants by account.

- **Repeat within 30 days:** of customers whose first order is at least 30 days old, how many ordered again within 30 days. Newer customers are left out, so the figure is not flattered or punished by people who have not had time to return.
- **Typical gap between orders** and **average order value**, each for households and for restaurants.
- **By first-order month:** customers gained, how many came back at all and within 30 days, and spend per customer.
- **Sudah lama tidak memesan:** customers past their usual rhythm (a household after 21 days, a restaurant after 7, or twice their own usual gap), biggest spenders first, with a prepared WhatsApp greeting.
  - The greeting is offered only for restaurants and for households who agreed to receive offers. The others are listed without a link.

### Customer and business benefits

- **Customer:** a simple way to be heard, and a prompt route to a replacement or refund when something was wrong.
- **Business:**
  - quality problems surface the same morning, per product;
  - the star rating earns trust on product pages and in search;
  - the repeat rate becomes the baseline for every later growth step (broadcasts, referral, weekly box promotion).
- **How to measure:** average rating and share of low ratings per week; repeat-within-30-days per first-order month; number of quiet customers greeted and how many order again.

### How it works (for the developer)

- **Ratings:**
  - tables `ratings` (one per order) and `rating_items` (stars per product);
  - SQL `create_rating` and `product_rating_summary` (migration `014_ratings.sql`);
  - `rateOrderAction` in `src/actions/care.ts`;
  - `src/components/shop/RatingForm.tsx`.
  Product stars are read with the catalogue cache and cleared when a rating arrives.
- **Retention:** `src/lib/retention.ts`, pure functions over `listOrderFacts` (orders reduced to customer, date and amount), rendered by `src/components/admin/CustomerReports.tsx`.
- **WhatsApp:** the text of `dipasaria_pesanan_sampai` changed (same three variables). If you already created it at Meta, edit its text there; until then customers still receive the old wording and the page works the same.

### Tests

- **SQL suite, section 26:** not before delivery, only the order's customer, stars 1–5, only products in the order, once per order, the 14-day window, the product summary.
- **Rules test: 47 checks** (12 new): the retention figures on a constructed set of customers, and ratings on the demo data layer.
- **Main browser suite: 123 of 123** (7 new checks): the customer rates a delivered order low; the dashboard, the report and the order page show it; the rating cannot be given twice; the retention section renders.
- **Screenshot:** `docs/screenshots/69-rating-mobile.png`.

### Owner setup

1. Run `supabase/migrations/014_ratings.sql`, then `supabase/schema.sql` again.
2. Update the text of the `dipasaria_pesanan_sampai` template at Meta from `docs/whatsapp-templates.md` (or create it with the new text).
3. Nothing else: both report sections fill in as orders are delivered.

---

## 14. Implemented after approval: morning brief, gift orders and the trader's-pick box

Items O2 and R3 of `docs/strategic-assessment.md`, which complete its "weeks 1–2" block.

### Morning brief (O2)

**Purpose:** the day's exceptions in one message, read on the way to the auction, instead of opening five screens.

**What it does:** at 02.00 WIB a message goes to the alert chat already used for errors (Telegram, Slack or Discord through `ALERT_WEBHOOK_URL`). It contains:
- today's deliveries: number of orders, value, households and restaurants; how many need weighing; QRIS and transfer money still unpaid; cash-on-delivery to collect; how many are gifts;
- the buying list, fresh fish first, the ten largest lines, with a link to the full list;
- **Perlu perhatian:** standing orders and weekly boxes that failed, guarantee reports waiting, low ratings from the last 24 hours, receivables past due by restaurant, WhatsApp messages waiting to be sent by hand, unresolved errors. When there is nothing, it says so;
- yesterday's sales, real gross margin (actual purchase cost from the buying log) and shrinkage, with the product that lost most.

The dashboard shows the same text under **Ringkasan pagi**, opened automatically when something needs attention, with **Kirim ke chat sekarang**. The margin and shrinkage arithmetic moved into `src/lib/daycost.ts`, shared with **Belanja subuh**, so both always agree.

**Running cost:** none. It is one scheduled call (`/api/cron/morning-brief`, in `vercel.json`) and one chat message.

### Gift orders (part of R3)

**Purpose:** a new occasion to buy. Sending fish or a box to parents, family or a client is common around holidays.

**What it does:**
- At checkout, a household ticks **Kirim sebagai hadiah**. The name and address become the recipient's. The buyer's WhatsApp number receives all order updates. The recipient's number is asked for the courier only. A card message (up to 300 characters) and a sender's name are optional.
- The sender always pays: cash on delivery is refused for gifts, in the database as well as in the form.
- The route sheet marks the drop "Hadiah · jangan sertakan nota atau harga", shows the card text to write, and gives the courier the recipient's number. The back-office order page and the customer's order page show the gift too.
- WhatsApp messages greet the sender (by the name on the card, or "Bapak/Ibu"), never the recipient. The buyer's account name and saved delivery details on the device are not overwritten with the recipient's.

### Trader's-pick box (part of R3)

**Purpose:** a subscription only a trader at the auction can offer. The owner chooses the best of the week; the customer trusts the choice.

**What it does:**
- **Kotak Pilihan Pedagang** is a value box in two sizes (about 1,5 kg for 2–3 people, Rp199.000; about 3 kg for 4–6 people, Rp379.000). The prices, costs and starting stock are placeholders to adjust in **Produk dan stok**.
- On **Belanja subuh**, the owner writes **Isi minggu ini** after seeing the auction, optionally in English too. Customers see it on the product page and in their weekly box. The packer sees it on the route sheet under each box, and the buying list shows it under the box line.
- It works with everything already built: the cart, the weekly box (each size is offered as a starting point), gifts and ratings.
- Any other product can become a trader's-pick box by setting `curated = true` on it in the database. There is no screen for that yet; it is rare enough.

### Tests

- **SQL suite, section 27:**
  - the gift fields are stored, and a gift without a card is still a gift;
  - an ordinary order is not a gift;
  - an invalid recipient number is refused, as are a card over 300 characters and cash on delivery;
  - weekly contents are stored on the product.
- **Rules test: 60 checks** (13 new):
  - gifts on the demo data layer;
  - the WhatsApp greeting for a gift;
  - retention naming the buyer;
  - the trader's-pick product and its contents;
  - the morning brief's sections, overdue receivables, its length limit, and a day without deliveries.
- **Main browser suite: 128 of 128** (5 new checks). It covers:
  - the brief on the dashboard;
  - the owner setting the box contents and the customer seeing them;
  - a guest gift checkout from product page to order page;
  - the route sheet with gift, recipient number, card and box contents;
  - the WhatsApp greeting.
- **Upgrade path:** checked on a copy of the previous schema with migrations 014 and 015, `schema.sql` and `seed.sql`.
- **Screenshots:** `docs/screenshots/70-traders-pick-mobile.png` to `72-route-gift-desktop.png`.

### Owner setup

1. Run `supabase/migrations/015_gifts_and_curated_boxes.sql`, then `supabase/schema.sql`, then `supabase/seed.sql`. The seed only adds the new box; your prices and stock are not touched.
2. Set `ALERT_WEBHOOK_URL` if you have not yet (README, "Protection and monitoring"); the brief then arrives at 02.00. Vercel's schedule is fixed in UTC, so 02.00 WIB is written as 19.00 UTC.
3. Set the trader's-pick box prices, cost and stock in **Produk dan stok**, replace its photo when you have your own, and write the first week's contents on **Belanja subuh**.
4. For the holidays, mention gifts in the WhatsApp status and on Instagram. A gift-only promo code is not built; a normal promo code works for gifts too.

## 15. Implemented after approval: seasonal pre-orders

Item R1 of `docs/strategic-assessment.md` ("weeks 3–4"), ranked second there.

**Purpose:** the highest-value days of the year (New Year's Eve, Chinese New Year, Lebaran) become plannable. Customers order and pay weeks ahead; the owner buys at the auction to the number of paid orders, instead of guessing.

### What it does

**For the owner (Pre-order musiman in the back-office):**
- Create a campaign with a name, a page address, an introduction (Indonesian and English), an optional photo and four dates:
  - the day it opens;
  - the last order day, which closes at the shop cut-off (20.00);
  - the first and last delivery days.
- The dates must run in that order: ordering closes before the first delivery day, so the buying can be planned. The delivery window is at most 14 days. Delivery days may be weeks beyond the usual six days ahead.
- A product joins a campaign from its product page (**Pre-order musiman**). It must have a fixed price, so the total is known and can be paid in advance; the database refuses a weighed pre-order product. Stock limits the quantity, as for any product.
- Each campaign shows:
  - its orders, paid (or tempo) and unpaid, and the sales that are certain;
  - orders per delivery day;
  - **Rencana pembelian:** quantities per size and delivery day, paid apart from unpaid (unpaid ones may still be cancelled at their payment deadline), with the stock left.
  On the delivery day the orders also appear on Belanja subuh, the route sheet and everywhere else, like any order.
- The morning brief adds one line per campaign that is open or still to deliver: orders, how many are paid, certain sales, and when it closes.

**For customers:**
- While a campaign is open (or about to open), a band under the shop's hero links to its page. The page shows the three facts (order by, delivered, paid in advance with limited quantities), the products, and how a pre-order works. Before opening it shows the opening date; after closing it says so, and products cannot be added.
- Pre-order products are not on the everyday shelves (categories, all products, featured, weekly boxes, restaurant standing orders). They appear on their campaign page, in search while the campaign is open, and on their own product page with a pre-order panel.
- At checkout, a cart with a pre-order product offers only the campaign's delivery days and explains them. Payment is QRIS or transfer for households, with the usual payment deadline; restaurants may also use tempo. Cash on delivery is refused.
- A pre-order can include everyday products with a fixed price for the same delivery. Weighed fresh fish is refused in a paid-in-advance pre-order (its total is only known after weighing), except for a restaurant on tempo. One order holds one campaign.

**For Google:** the campaign page and its products are in the sitemap while the page is public. Product data says *PreOrder* while orders are open and *OutOfStock* once closed. Pre-order products are left out of the Merchant Center feed.

### Rules in the database

`place_order` enforces all of it, whatever the form sends:
- the campaign must be switched on, open, and not past its cut-off;
- the delivery date must be a campaign day;
- one campaign per order;
- no cash on delivery;
- no weighed products unless on tempo.

An everyday order still cannot use a campaign's far-off date. The order keeps the campaign it was placed under (`orders.campaign_id`). Deleting a campaign leaves its orders and products in place, unlinked.

### Example campaign

The seed adds **Malam Tahun Baru**: a grill box in two sizes (Rp549.000 and Rp989.000) and jumbo tiger prawns (Rp285.000 per kg), stock 40, 20 and 30, open now, last order 28 December, delivery 30–31 December. On a real project it is added switched off: set prices, costs, stock and photos, then switch it on. The photos are copies of existing product photos.

### Tests

- **SQL suite, section 28:**
  - a pre-order on a campaign day, recording its campaign, with a known total, a payment deadline and stock taken;
  - refusals: dates outside the campaign, an everyday order on a campaign day, weighed fish without tempo, cash on delivery, two campaigns in one order, a closed, not-yet-open or switched-off campaign;
  - a restaurant on tempo adding weighed fish;
  - the fixed-price and date-order constraints;
  - deleting a campaign unlinks its products.
- **Rules test: 79 checks** (19 new): campaign states and dates, validation, the demo data layer's pre-order rules, the buying plan's paid and unpaid split, and the brief's pre-order line.
- **Main browser suite: 139 of 139** (11 new checks):
  - the owner creates a campaign, with a wrong date order refused first;
  - linking a weighed product is refused;
  - the shop banner;
  - pre-order products absent from a category;
  - the campaign page and product panel;
  - checkout offering only the campaign days and no cash on delivery;
  - the order booked on the chosen day;
  - the buying plan counting it;
  - after closing, the add button disabled.
- **Upgrade path:** checked on a copy of the previous schema with migration 016, `schema.sql` (twice) and `seed.sql`.
- **Screenshots:** `docs/screenshots/73-preorder-page-mobile.png` to `75-admin-preorder-desktop.png`.

### Owner setup

1. Run `supabase/migrations/016_seasonal_preorders.sql`, then `supabase/schema.sql`, then `supabase/seed.sql`.
2. In **Pre-order musiman**, open *Malam Tahun Baru*, check the dates, and in **Produk dan stok** set the prices, costs, stock and photos of its two products. Then tick **Tampilkan di toko**.
3. For Chinese New Year (early February 2027) and Lebaran (around the second week of March 2027), create a campaign three to four weeks ahead, add its products, and choose them from each product's **Pre-order musiman** field. Please check the exact holiday dates against the official calendar.
4. Announce it on Instagram and the WhatsApp status, linking the campaign page.

## 16. Implemented after approval: restaurant sales kit, virtual accounts and refund records

Items R2 and O1 of `docs/strategic-assessment.md` ("weeks 5–6"). Both serve restaurants, the segment with the most volume, and build on receivables.

### Quotations (R2)

**Purpose:** hotels, caterers and restaurant groups buy on a written quotation. Sending one today means a spreadsheet and a PDF by hand, then typing the agreed prices in again.

**What it does:**
- **Penawaran harga** in the back-office:
  - write a quotation for an existing account (from its page in Piutang, "Buat penawaran") or for a prospect;
  - pick catalogue sizes; each price starts at the wholesale price (or the account's current price);
  - each line shows the margin against cost, highlighted under 8%;
  - set the acceptance deadline (at most 90 days), the price period and a note.
- **Tandai terkirim dan buat tautan** gives a signed link and a ready WhatsApp message. The link opens without signing in and cannot be forged or pointed at another quotation.
- The customer sees the quotation as a document: the seller's and buyer's NPWP, wholesale price struck through beside the quoted price, the price period, and the ordering and payment terms. They can print it to PDF and accept it with their name and a confirmation tick.
- **Accepting** turns every line into a contract price for the account, from the later of today and the start of the price period, until its end (or until changed).
  - A prospect gets a business account waiting for approval in **Pelanggan**, with the quotation's details and NPWP.
  - If the phone number already has an account, that account is used.
  - The owner gets a message in the alert chat.
- **The database enforces the rules** (`accept_quote`): only a sent quotation, before its deadline, once, with products that still exist. An accepted quotation cannot be edited. A draft or declined quotation's link shows nothing to accept.

### Tax-invoice details (R2, with N16)

- Each restaurant has an NPWP (15 or 16 digits; punctuation ignored) and the name and address registered with it. They can be entered by the restaurant when signing up (optional) or by the owner in **Pelanggan**.
- The business's own NPWP and registered name are set in **Pengaturan**.
- Both are printed on invoices (faktur), statements (rekening koran) and quotations. Nothing calculates VAT. Whether VAT applies depends on the product (fresh and processed goods are treated differently) and on the business being registered as a PKP, which is also needed to issue a formal tax invoice (e-Faktur). Please confirm with your accountant; the fields make the documents ready for that conversation.

### Virtual accounts (O1)

**Purpose:** no more matching bank transfers by hand. For a large restaurant invoice a virtual account costs a flat fee (about Rp4.000, to confirm in the Midtrans agreement) where QRIS costs 0,7% (Rp14.000 on Rp2.000.000).

**What it does:**
- A **transfer** order whose final amount is known shows **Bayar dengan transfer ke virtual account**. The customer picks BCA, BNI or BRI and gets an account number for the exact amount, with instructions for m-banking, ATM and transfers from other banks. The page confirms the payment by itself, like QRIS; there is no "I have paid" step.
- The virtual account stays open for a day, never past the order's payment deadline. Choosing the same bank again reuses it; another bank closes the first, so an order can never be paid twice through the gateway.
- **Restaurants on tempo** can pay from the statement link: they choose overdue invoices, everything delivered, or everything including orders not yet delivered (or another amount, from Rp10.000). The money is recorded as an account payment with the virtual-account reference and matched to the oldest invoices, exactly like a payment recorded by hand.
- Paid after cancellation, paid twice, or a different amount: noted on the order and sent to the alert chat, as for QRIS. The order history says "Virtual account otomatis".
- Banks: `MIDTRANS_VA_BANKS` (default `bca,bni,bri`; `permata` and `cimb` also work). Each must be activated in the Midtrans dashboard. Mandiri uses a different flow (bill key) and is not offered.
- Without a Midtrans key, transfer orders keep the manual bank details and "I have paid". In demo mode the demo gateway shows the whole flow with "Simulasikan transfer (demo)".

### Refund records (O1)

- On the order page, **Pengembalian dana** records the amount, date, method, bank reference, an optional note and a photo of the receipt. The photo is compressed in the browser, as for guarantee photos. It can be linked to a guarantee report decided as a refund.
- Refunds on an order can never add up to more than was received for it: gateway payments, or the total if it was marked paid by hand, or cash collected.
- An order waiting for a refund ("Perlu pengembalian dana") closes ("Dibatalkan") when the refund is recorded. Its history says "Dana dikembalikan".
- **Laporan** lists the period's refunds with their proof. The morning brief lists orders still waiting for a refund under "Perlu perhatian".

### Fixes found while testing

- The order page in the back-office kept showing the old payment status after a refund was recorded below it. It now takes the refreshed order.
- The refund form did not pick up the amount to refund when the order was cancelled on the same page. It now does.

### Tests

- **SQL suite, sections 29–31:**
  - a virtual-account payment pays an order;
  - an account payment is recorded once, matched to invoices, with repeated notifications ignored;
  - payments belong to an order or an account, with a known method;
  - refunds: limits, date, method and proof format, closing a refund-due order;
  - NPWP validation and storage;
  - quotations: a prospect gets a pending account with contract prices; the same phone reuses its account; a later price period; drafts, expired and accepted quotations are refused.
- **Rules test: 92 checks** (13 new), the same rules on the demo data layer, plus NPWP formatting and quotation states.
- **Main browser suite: 153 of 153** (14 new checks):
  - a transfer order paid by virtual account;
  - cancelling it and recording the refund with a photo;
  - a restaurant paying from its statement link;
  - a quotation with a malformed NPWP refused, then saved, sent, opened, a tampered link refused, accepted, and the prospect's account waiting for approval.
- **Midtrans suite: 28 of 28** (8 new), against a local stand-in of the Midtrans API:
  - the bank_transfer charge (bank, order id, expiry);
  - the number shown is the one Midtrans issued;
  - the same bank is reused;
  - settlement pays the order;
  - a restaurant's statement payment through Midtrans.
- **Upgrade path:** checked on a copy of the previous schema with migration 017, `schema.sql` (twice) and `seed.sql`.
- **Screenshots:** `docs/screenshots/76-virtual-account-mobile.png` to `80-quote-mobile.png`.

### Owner setup

1. Run `supabase/migrations/017_sales_kit_and_virtual_accounts.sql`, then `supabase/schema.sql`, then `supabase/seed.sql`.
2. In the Midtrans dashboard, activate bank transfer (virtual account) for BCA, BNI and BRI. BCA usually needs its own activation step. Confirm the fee per transaction in your agreement. Set `MIDTRANS_VA_BANKS` only if you want other banks.
3. Test in the sandbox: place a transfer order, open a BNI virtual account, pay it with Midtrans' simulator, and check that the order turns "Lunas" by itself.
4. In **Pengaturan**, enter your registered business name and NPWP if you want them on documents.
5. Ask your restaurants for their NPWP (Pelanggan) when they need tax-ready invoices.
6. For the first hotel or caterer prospect, write a quotation in **Penawaran harga** and send the link.

## 17. Implemented after approval: daily prices from auction cost and the price card

Items N1 and N5 of `docs/strategic-assessment-2.md`.

### Harga hari ini (N1)

**Purpose:** auction costs move every day; prices changed only when someone remembered to edit them. Quotations now lock restaurant prices for weeks. This keeps the margin target visible every morning.

**What it does:**
- **Cost per size from the buying log.** The purchases logged on Belanja subuh give this morning's cost per unit for each product.
  - Purchases are logged per product, not per size. For a product with several sizes in the same unit, the morning's average is spread across them in the proportion of their stored costs (a larger fish usually costs more per kg). A product with one size gets the exact cost.
  - Without a purchase today, the latest logged day is used and labelled; without any purchase, the stored cost.
- **For each size, the screen shows:**
  - the cost (editable);
  - the household and wholesale prices with their margins;
  - the price that keeps each target margin, rounded up to the next Rp1.000.
- **Target margins** are set in **Pengaturan**: 20% for households and 12% for restaurants by default. The current placeholder prices sit at a median of about 28% and 15%; with targets at those medians, the "to check" list flagged almost the whole catalogue, which would make it easy to ignore.
- **Filters:** "Perlu dicek" (bought this morning, or under a target), "Dibeli pagi ini", "Semua", and by category.
- **Changing prices:**
  - "Pakai saran" fills one row's suggested prices, higher or lower.
  - "Naikkan yang di bawah target" only raises prices that are under target. Lowering a price is always a choice made row by row.
  - Nothing changes until **Simpan N perubahan**.
- **Saving** also updates each size's stored cost, so margins in reports, the buying list and quotations use the latest cost. Orders already placed keep their prices.
- **Contract margin watch:**
  - Restaurant contract prices in force today are compared with the last 7 days' cost per size. Those under the wholesale target are listed with restaurant, product, price, cost, margin and end date, lowest margin first.
  - The dashboard shows a banner, and the morning brief lists them under "Perlu perhatian".
  - Ended contracts and suspended accounts are left out.
- **Quotations:** the editor's margin column now uses the same 7-day cost instead of the stored cost field.
- **Demo mode** includes this morning's purchases for four fish (kakap at a higher cost than stored, so the screen has something to flag).

### Price card (N5)

**Purpose:** the cheapest repeat-order channel. Posting to WhatsApp Status, Instagram or a restaurant group costs nothing per recipient, unlike a broadcast.

**What it does:**
- On **Harga hari ini**, choose:
  - the sizes for the card (this morning's purchases are preselected);
  - household or restaurant (wholesale) prices;
  - the format: WhatsApp Status 9:16 (1080 × 1920) or a post 4:5 (1080 × 1350);
  - an optional note.
- A live preview shows the card. **Unduh gambar** saves the PNG. **Bagikan** opens the phone's share sheet with the image (for WhatsApp), where the phone supports it.
- Rows that do not fit are counted as "+N produk lain" with the shop's address. Long names are shortened rather than wrapped.
- Pre-order products are left out of the card. Restaurant-only sizes appear only on the restaurant version.
- **Daftar harga (PDF):** the same list as a printable page with the seller's tax details, for restaurants that want a document.
- The image is drawn on the server with Next's built-in image renderer and the brand fonts, which are stored in `src/assets/fonts` (Barlow Condensed and Plus Jakarta Sans, SIL Open Font License, licence files included). It needs the admin login, because the restaurant version shows wholesale prices.

### Fix found while testing

- A browser test from section 16 searched the order list without `all=1`. After 20.00 WIB the test order is booked two days ahead and the default list did not show it. The test now searches all dates. Only the test changed.

### Tests

- **SQL suite, section 32:** default targets, and targets outside 0–80% refused.
- **Rules test: 102 checks** (10 new). They cover:
  - the morning and 7-day cost from purchases only (waste and older days left out);
  - spreading the cost across sizes;
  - suggested prices and margins;
  - flagged rows;
  - the contract in force (ended contracts and suspended accounts left out);
  - zero prices allowed only for restaurant-only sizes;
  - the card's line limit and "more" count, pre-orders left out, restaurant-only sizes;
  - the demo purchases.
- **Main browser suite: 163 of 163** (10 new checks). They cover:
  - this morning's cost and the suggestion on the screen;
  - the contract under target listed;
  - "Pakai saran", saving, and the new price in the shop;
  - the dashboard banner;
  - the card preview in both formats, the PNG download, the card refused without login;
  - the printable wholesale list.
- **Every other suite passes:** SQL, backups, search (38), Midtrans (28), WhatsApp (19).
- **Upgrade path:** checked on a copy of the previous schema with migration 018, `schema.sql` and `seed.sql`.
- **Screenshots:** `docs/screenshots/81-admin-daily-prices-desktop.png`, `82-price-card-story.png` (the card itself), `83-price-list-desktop.png`.

### Owner setup

1. Run `supabase/migrations/018_daily_prices.sql`, then `supabase/schema.sql`.
2. In **Pengaturan**, set the two target margins to what you want to earn.
3. Each morning, log purchases on **Belanja subuh** as now, then open **Harga hari ini**:
   - check the flagged rows and save the prices you agree with;
   - make the card, and post it to Status and the restaurant groups.
4. When a contract appears under target, adjust it on the restaurant's page in Piutang or send a new quotation.

## 18. Implemented after approval: lot records

Item N2 of `docs/strategic-assessment-2.md`, which includes D2 (traceability and cold-chain record) from the first assessment.

**Purpose:** the site already promised three things the system could not back up:
- every lot photographed ("dipilih dan difoto per lot");
- the lot named on the final invoice;
- halal certificates available for every lot.

These records make the promises true, and give hotels and larger kitchens the food-safety records they ask for.

### What it does

**Lot codes and photos (Belanja subuh)**
- Every purchase gets a lot code when it is logged: `L-` and the delivery date, then its number that day (for example `L-261128-07`). The database assigns it, so two people logging at once cannot get the same code. Leftover and waste entries get none.
- The time it was logged is kept as the purchase time. The supplier field suggests names already used, so the same supplier is always written the same way. That matters because documents are matched by supplier name.
- The camera button on each purchase takes or picks a photo. It is reduced in the browser to about 250 KB and stored publicly; a thumbnail appears next to the entry.
- Purchases logged before this update get lot codes from the migration, numbered by the time they were logged.

**On the product page**
- "Foto lot pagi ini" shows today's lot photo of that product, with the lot code and the time.
- For seafood it says the lot was bought at the Muara Baru auction; for other products, that it was received from the supplier.

**On orders**
- When a product has one lot for the delivery date, each order line shows it.
- With several lots, the route sheet (and the order page) asks which lot was packed, with supplier and time beside each code. The choice is checked: only a lot of that product for that delivery date is accepted.
- When the order leaves ("Dalam pengiriman") or is delivered, every line whose product has exactly one lot gets that lot written on it. A lot logged later cannot change what the invoice says.

**Temperatures**
- The route sheet has fields for the core temperature at packing and at dispatch for each order. Values run from −30 to 15 °C; comma or point both work.
- The printed route sheet and the invoice show them.

**Supplier documents (new back-office page: Dokumen pemasok)**
- **Upload:** a certificate as a PDF, JPG, PNG or WebP, up to 2 MB, with:
  - its supplier, written as on Belanja subuh;
  - its type (halal, NKV, other);
  - its number and validity.
  
  The file type is checked from its contents, not its name.
- **On invoices:** the faktur, and the invoice opened from a restaurant's statement link, has a **Ketertelusuran** box. It shows the temperatures and links the documents of the suppliers of the lots in that order, valid on the delivery date.
  - A restaurant opens them without signing in, through a signed link valid for 60 days that cannot be altered.
  - In production the link redirects to a five-minute address in private storage.
- **Expiry warnings:** documents that have expired or end within 30 days are flagged on the dashboard and in the morning brief.

**Storage**
- Lot photos and documents are kept in Supabase Storage: bucket `lot-photos` is public, bucket `documents` is private. `schema.sql` creates both.
- In demo mode they are kept in memory, and the demo has a photographed kakap lot this morning.
- At about 250 KB per photo and 15 lots a day, the free plan's 1 GB lasts about nine months. After that, remove old photos or move to the Pro plan.
- **The nightly backup covers the records but not the files.** The database backup covers the records (lot codes, documents table) but not the files in storage. Keep the suppliers' original certificate files.

### Fixes found while testing

- **Quotation page:** after a customer accepted a quotation, the confirmation disappeared at once. The server refresh that follows the action re-rendered the page as "accepted" without the message. The page now keeps the same component in both states, so the confirmation stays, and a later visit shows "Penawaran ini sudah diterima oleh …". The earlier test had passed only by timing.
- **Buying-log label:** the supplier field's label changed from "Pemasok / lot" to "Pemasok", because lot codes are now automatic. An older browser test was updated to match.

### Tests

- **SQL suite, section 33:**
  - lot codes are numbered per date, leftovers get none, and a deleted number is not reused;
  - lots are filled in on dispatch, and not before;
  - a line is left open when its product has two lots;
  - the temperature range;
  - the document type and file-type rules.
- **Rules test: 113 checks** (11 new), the same rules on the demo data layer, plus:
  - lot choice validation;
  - which documents an invoice links (valid ones, supplier name in any case);
  - the expiry list;
  - recognising files from their first bytes;
  - the size limit before decoding.
- **Main browser suite: 172 of 172** (9 new checks). They cover:
  - the product page lot photo;
  - two lots logged with codes, one photographed;
  - two documents uploaded and a disguised file refused;
  - the dashboard expiry warning;
  - the lot chosen on the route sheet, with temperatures;
  - the invoice naming the lot, the temperatures and only the right supplier's certificate;
  - the certificate opened without signing in;
  - a tampered link refused.
- **Every other suite passes:** SQL, backups, search (38), Midtrans (28), WhatsApp (19).
- **Upgrade path:** checked on a copy of the previous schema with existing purchases, migration 019, `schema.sql` (twice) and `seed.sql`. Existing purchases got their lot codes and new ones continued the numbering.
- **Screenshots:** `docs/screenshots/84-product-lot-photo-mobile.png` to `88-invoice-trace-desktop.png`.

### Owner setup

1. Run `supabase/migrations/019_lot_records.sql`, then `supabase/schema.sql`. In the Supabase dashboard, Storage should now show the buckets `lot-photos` and `documents`.
2. In **Dokumen pemasok**, upload each chicken supplier's halal certificate and NKV, with their validity, using the supplier names you write on Belanja subuh.
3. At the auction, log each purchase as now and photograph the lot.
4. At packing, choose the lot where the route sheet asks, and write the two temperatures.
5. The site's three promises (lots photographed, lots on invoices, halal certificates per lot) are now backed by the system, as long as these steps are done every day. If photos will not be taken for every lot, soften "dipilih dan difoto per lot" on the shop page.


## 19. Implemented after approval: staff logins and the activity log

Item D1 of `docs/strategic-assessment-2.md`: staff roles, the driver's view and the cleaning partner's sheet.

**Purpose:** until now there was one back-office login. Anyone who packed, drove or chased payments either used the owner's password or did not use the system. That meant:
- a driver could see margins and change prices;
- nobody could tell who had changed what;
- a password shared with one person who leaves has to be changed for everyone.

### Who can do what

| Role | Sign-in | Can | Cannot |
|---|---|---|---|
| Pemilik (owner) | Email and password (Supabase Auth, `admins` table), as before | Everything, plus Tim, Aktivitas, Pengaturan, Sistem | — |
| Keuangan (finance) | WhatsApp code | Dashboard with sales and margin, orders, payment status, cancelling, refunds, guarantee claims, receivables, contract prices, statements, quotations, reports, customers and business accounts, WhatsApp queue | Prices and products, weighing, Belanja subuh, settings, the team |
| Pengemas (packer) | WhatsApp code | Dashboard (without money), orders, weighing, internal notes, Belanja subuh with the buying log and lot photos, lots and temperatures, supplier documents, the route sheet and delivery | Payments, cancelling, refunds, receivables, reports, prices, costs and margins, settings |
| Kurir (driver) | WhatsApp code | The route sheet: addresses, contacts, delivered or failed, cash collected | Everything else, including lot and temperature inputs |

- Every back-office page calls `requireAdmin(cap)` and every server action calls `guard(cap)` with the capability it needs (`src/lib/roles.ts`). A page or action that names none is owner-only, so anything added later is closed to staff until it is given a capability on purpose.
- A page a role may not open sends the member to their start page (the dashboard, or the route sheet for a driver). The menu shows only what the role may open.
- Hiding a button is a convenience, not the protection. The browser test presses the owner's cancel button with a packer's session; the server refuses it and the order stays open.
- Inside pages:
  - the order page hides payment controls, cancel, costs and margin from a packer, and weighing from finance;
  - the dashboard hides sales, margin, receivables, the morning brief and error counts from a packer;
  - Belanja subuh hides sales and margin from a packer (the purchase costs they log stay visible);
  - only the owner can send the brief or run standing orders by hand;
  - a driver's route card has no lot or temperature inputs.

### Staff sign-in

- On the login page, the "Tim (WhatsApp)" tab asks for the number, sends a 6-digit code to it and signs in for 12 hours.
- It reuses the household-login channel (the WhatsApp authentication template) with its own tables (`staff`, `staff_login_codes`, `staff_sessions`) and SQL functions (`staff_request_code`, `staff_login`). Codes are hashed with a different prefix, so a household code can never open the back-office.
- The same limits as household logins: one code a minute, 10 minutes valid, locked after 5 wrong tries, plus the per-number and per-device rate limits.
- For a number that is not on the team, nothing is stored and the answer is the same as for a real member, so the form does not reveal who works at Dipasaria.
- Saving a member (a new role, a new number, or deactivation) ends their sessions at once. Removing a member removes their sessions.
- Logging out ends both kinds of session.

### Tim and Aktivitas (owner only)

- **Tim:** add a member (name, WhatsApp number, role), change them, deactivate or reactivate them. It shows when each last signed in and what each role can do.
- **Aktivitas:** every change to these, with who made it, their role, the record and the before and after values:
  - order status, cancellations, weighing, payment status, payment deadlines, refunds, delivered and failed deliveries, lots and temperatures, guarantee decisions;
  - variant prices and costs (each changed field), Harga hari ini (every size changed in one save), products, availability, promos, seasonal pre-orders;
  - settings (each changed field), delivery areas and slots;
  - business accounts, access codes, credit limits and terms, restaurant payments, contract prices, quotations;
  - purchases, supplier documents, the team.
- It can be filtered by day range and by person. Writing the log never blocks the change itself: a failure is reported to monitoring.

### Prep sheet for the cleaning partner

- When a delivery date has prep notes, Belanja subuh shows a link to open or send by WhatsApp. It is a read-only page with the products, quantities, number of orders and prep notes (cleaned, filleted, portioned and so on), with no customer names, addresses or prices.
- Each prep line is named by order code, never by customer.
- The link is signed with `SESSION_SECRET` and works until the end of the day after the delivery date. A forged link gives 404.

### Fix found while testing

- **Customer names on the prep sheet:** the first version reused the buying list's prep notes, which start with the customer's name ("Ibu Rina: Fillet 2 kg"). The browser test checks that no customer name appears on the sheet, and it failed. The sheet is now built from the orders and names each line by order code only (the code is on the packing label, so the partner and the packer still match them). Belanja subuh, which only the team sees, keeps the names.

### Not done, and why

- **Two-step login for the owner:** left out on purpose. It depends on Supabase Auth's multi-factor setup, which cannot be tested here without a live project. A mistake there would lock the owner out of their own back-office. It is a dashboard setting in Supabase (Authentication, Multi-Factor) and can be added later with a short code change. Staff codes already prove that the person holds the phone.
- **Per-member permissions** (for example a packer who may also change prices): roles are fixed. Three roles cover how a business this size works, and fixed roles are easier to check. The owner can give a trusted person the owner login instead.

### Tests

- **SQL suite, section 34:**
  - a stranger or an inactive member gets no code and nothing is stored;
  - one code a minute;
  - a staff code does not open a customer session;
  - wrong, right and reused codes;
  - lock after five wrong tries;
  - the 12-hour session and last-login time;
  - unique numbers and no "owner" role in the table;
  - removing a member removes their sessions;
  - activity ids.
- **Rules test:** 127 checks (14 new). They cover:
  - owner-only without a capability;
  - each role's capabilities;
  - the menu's section map;
  - member validation;
  - the demo team: stranger, duplicate number, sign-in, role change ending the session, deactivation;
  - the activity log.
- **Main browser suite: 199 of 199** (27 new checks). They cover:
  - the owner adding a packer on Tim;
  - a number that is not on the team gets the same answer and no code;
  - the packer signing in with the code shown in demo mode;
  - the packer's menu and dashboard: no money, prices or settings;
  - six owner or finance pages sending the packer back;
  - the price card refused to the packer;
  - no cancel, payment controls or costs on the order page, while the packing temperature can be saved;
  - a cancel sent with the packer's session refused by the server;
  - the driver landing on the route sheet with nothing else, and without lot or temperature inputs;
  - finance seeing receivables and reports but not products;
  - a deactivated packer signed out at once;
  - Aktivitas listing weighing, daily prices, team changes and the packer's temperature by name;
  - the prep sheet: a forged link refused, the real one opening without signing in with no customer names or prices.
- **Every other suite passes:** SQL, backups, search (38), Midtrans (28), WhatsApp (19).
- **Upgrade path:** checked on a copy of the previous schema and seed, with migration 020, `schema.sql`, `seed.sql` and `schema.sql` again. The four new tables and both functions are in place.
- **Screenshots:** `docs/screenshots/89-admin-team-desktop.png` to `93-prep-sheet-desktop.png`.

### Owner setup

1. Run `supabase/migrations/020_staff_logins.sql`, then `supabase/schema.sql`.
2. Staff codes go out through the same WhatsApp template as household logins (`dipasaria_kode_masuk`). If household logins work, staff logins work. Sistem shows whether it is set up.
3. On **Tim**, add each packer, driver and finance person with their own WhatsApp number. Ask them to sign in on the "Tim (WhatsApp)" tab.
4. Stop sharing the owner password. If it has been shared, change it in Supabase (Authentication, Users).
5. Check **Aktivitas** now and then, above all after price changes and cancellations.
6. For the cleaning partner: when there are prep notes, Belanja subuh shows "Lembar persiapan". Send the link by WhatsApp each morning.

## 20. Implemented after approval: app notifications as a channel next to WhatsApp

Item O4 of the first assessment, recommended as #4 in `docs/strategic-assessment-2.md`.

**Purpose:** every automatic order update is a WhatsApp template message, and Meta charges for those.
- Third-party sources put Indonesia's October 2026 rate card at US$0.0250 (about Rp357) per utility message, plus 11% VAT ([Chatmaxima](https://chatmaxima.com/whatsapp-api-pricing/indonesia/), [Bigin](https://www.bigin.com/articles/whatsapp-business-api-pricing-update.html), [Flowcall](https://www.flowcall.co/blog/whatsapp-business-api-pricing)). They disagree on whether replies inside the 24-hour customer-service window are still free.
- I could not open Meta's own rate card to confirm.
- At up to six updates per household order (received, invoice, paid, out for delivery, delivered, sometimes a reminder), that is roughly Rp2,000–2,400 per order.

App notifications (web push) carry the same updates for free to customers who switch them on.

### What it does

**Customers**
- The order tracking page (while the order is open) shows "Kabar pesanan lewat notifikasi" with a button to turn them on. That browser then receives that order's updates.
- A signed-in household or restaurant account page offers the same for every order from the account's number.
- Once a browser has notifications on, opening another order's tracking page links that order too, without asking again.
- It works on Android and on computers (Chrome, Edge, Firefox). On iPhone it works only when the shop is added to the Home Screen; the panel explains how instead of showing a button that cannot work.
- Customers can turn notifications off from the same panel.
- Tapping a notification opens the order's tracking page. The service worker opens only pages on this site.

**The owner (Pengaturan)**
- Each automatic message type now has a channel next to its on/off switch.

| Channel | What happens |
|---|---|
| WhatsApp saja | As before |
| Notifikasi dulu, WhatsApp bila tidak ada | Sent as a notification when the customer has one and the push service accepts it. Otherwise it goes by WhatsApp (or waits in Pesan WA to send by hand) |
| Notifikasi saja | Sent as a notification, or not at all; the outbox row says "Dilewati" with the reason |

- Defaults:
  - *Notification first:* order received, payment received, out for delivery, delivered, standing order created, back in stock.
  - *WhatsApp only:* the final invoice, payment reminder, cancellation, guarantee decision and restaurant statement. These ask the customer to pay or act, so a missed notification costs more than the message.
- A field for the cost of one WhatsApp message (default Rp396, VAT included) feeds the estimate below.

**Pesan WA**
- This month's counts: WhatsApp messages sent with their estimated cost, messages sent as notifications instead and what they saved, messages sent by hand, and the number of devices with notifications on.
- A message delivered as a notification is listed as "Notifikasi aplikasi" and is never sent again by WhatsApp. It keeps the same outbox row, so the one-message-per-event rule still holds.

**Sistem** shows whether the VAPID keys are set.

### How it works

- `src/lib/notify/channels.ts` holds the channel rules, defaults, push-service allowlist and the monthly estimate.
- `src/lib/notify/push.ts` sends one notification:
  - the `web-push` library encrypts the message for the browser (aes128gcm) and signs it with the shop's VAPID key;
  - the request is sent with `fetch`, with an 8-second timeout;
  - a push service that answers 404 or 410 means the browser unsubscribed, and its rows are removed.
- In `notify()`, a message with a notification channel is written to the outbox as "sending" so the retry sweep leaves it alone. The notification is tried; the row then becomes "pushed", "skipped", or goes on to WhatsApp exactly as before.
- `/api/push` links or unlinks a browser:
  - **Order links** need the order code and phone, as the tracking page does.
  - **Phone links** need a signed-in household or restaurant session. Nobody can receive another person's updates by typing their number.
  - **Requests:** only same-origin requests are accepted, and they are rate-limited.
  - **Endpoints:** only the browsers' push services are accepted (Google, Mozilla, Microsoft, Apple; https only, no other ports). The server never posts to an address a visitor chooses.
- Table `push_subscriptions`:
  - one row per browser and scope;
  - order links are removed with their order;
  - deleting a household account removes the browsers linked to its number.
- Migration `021_notification_channels.sql`.

### Not done, and why

- **Wait for a notification to be read, then fall back to WhatsApp:** a push service accepting a message does not prove the customer saw it. Waiting and then sending WhatsApp would need a scheduled check per message and reports of notifications being opened. Instead, messages that need action stay on WhatsApp by default. If a customer misses notifications, the owner can switch that message type back to WhatsApp in one click.
- **Marketing notifications:** none are sent. The same channel could carry offers later, but they need their own consent, separate from order updates.

### Tests

- **SQL suite, section 35:**
  - a browser is linked to an order or a phone, never both or neither, and only once per scope;
  - endpoint format;
  - order links go with their order and phone links stay;
  - the new "pushed" status, and an unknown status refused;
  - the cost range.
- **Rules test: 137 checks** (10 new). They cover:
  - defaults and the owner's choice;
  - unknown channels ignored;
  - the push-service allowlist, including plain http, look-alike hosts, internal addresses and other ports;
  - the test-origin exception;
  - key validation;
  - the monthly estimate;
  - links on the demo data layer.
- **Main browser suite: 211 of 211** (12 new checks). The suite runs a stand-in push service on port 4030 (`PUSH_TEST_ORIGIN`) and holds the browser's keys, so it decrypts what the shop sends. The checks:
  - the tracking page offers notifications;
  - a browser links to an order with its code and phone;
  - a foreign endpoint, the wrong phone, a phone link without a session, and a cross-site request are each refused;
  - when the owner sends the order out, the notification arrives encrypted (aes128gcm), VAPID-signed, with the right title, the order code and the tracking path;
  - every linked browser is tried;
  - Pesan WA lists the update as "Notifikasi aplikasi" with nothing left to send by WhatsApp;
  - the month's counts show the saving, and the browser the push service called gone is removed;
  - a browser can switch off;
  - with "notification only" chosen in Pengaturan for the delivered message and no browser left, the message is skipped and nothing is sent.

  Every earlier WhatsApp check still passes with notifications enabled: no customer in those journeys has them on, so "notification first" falls back to WhatsApp each time.
- **Every other suite passes:** SQL, backups, search (38), Midtrans (28), WhatsApp (19).
- **Upgrade path:** checked on a copy of the previous schema with an existing outbox row, migration 021, `schema.sql`, `seed.sql` and `schema.sql` again. The status rule includes "pushed" and the settings defaults are in place.
- **Screenshots:** `docs/screenshots/94-tracking-push-optin-mobile.png` to `96-admin-settings-channels-desktop.png`.

### Fixes found while testing

- **Skipped messages were invisible:** a message skipped because the customer had no notifications was recorded but not listed on Pesan WA. The "recent" list now includes skipped messages with their reason.
- **Messages sent by hand counted as paid:** the first monthly estimate counted a message the owner sent through wa.me and then marked as sent as if the paid API had sent it. It is now counted with the manual ones, and the browser test checks that the automatic WhatsApp count stays at zero without the API.
- **Headless browser permission:** headless Chromium reports notifications as blocked even when the test grants them. The test sets the "not asked yet" state a phone shows, so the button can be checked. Real Chrome is not affected.

### Owner setup

1. Run `supabase/migrations/021_notification_channels.sql`, then `supabase/schema.sql`.
2. Run `npx web-push generate-vapid-keys` once. In Vercel, set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (`mailto:` and the shop's email), then redeploy. Keep the keys: new ones would make every customer switch notifications on again. Sistem should show "Notifikasi aplikasi" as Baik.
3. In Pengaturan, check the channel per message. The defaults are a sensible start.
4. Tell customers in the order confirmation chat or on the packing slip: "Nyalakan notifikasi di halaman pesanan agar kabar pengiriman tidak perlu lewat WhatsApp." The saving grows with the share of customers who do.
5. After a month, compare WhatsApp sent and notifications on Pesan WA against Meta's invoice, and correct the cost per message in Pengaturan if needed.

## 21. Implemented after approval: WhatsApp order reader for restaurants (phase 1)

Item N3 of `docs/strategic-assessment-2.md`, recommended as #5.

**Purpose:** restaurants already order by WhatsApp in free text ("kakap 5 kg disiangi, udang 40 3 kg, telur 2 rak buat besok"). Someone has to retype each message into an order, which is slow and invites mistakes in size, quantity or day. The reader turns the message into a priced draft that a person checks and places in one tap. Restaurants keep ordering the way they already do.

### What it does

**Pesanan → Pesanan dari WhatsApp** (owner and finance; also linked from the order list)
1. Choose the restaurant and paste its message (up to 2,000 characters).
2. **Baca pesanan** sends the message to Claude, which returns a draft:
   - one line per product, with the catalogue size, quantity in that size's unit and preparation;
   - the delivery day;
   - the time the restaurant asked for;
   - a note for the kitchen;
   - anything it did not understand.
3. The draft is checked in code before it is shown (`resolveDraft` in `src/lib/orderReader.ts`):
   - a size id that is not in the catalogue, or no product at all: the line stays, with its words, as "pilih produknya";
   - a missing quantity is flagged, never guessed;
   - a quantity under the minimum or off the step is raised to the nearest valid amount and flagged;
   - a preparation that belongs to another product is cleared and flagged;
   - a product switched off or sold out is flagged;
   - a day the restaurant cannot order for (past the cut-off, too far ahead) or no day at all becomes the nearest day, with a warning;
   - the model's own doubts come through as its question ("Bawal hitam tidak ada di katalog. Ganti dengan ikan lain?").
4. Every line can be changed (product, quantity, preparation), removed or added. The day, delivery time, payment method and note can be changed too.
5. Prices, delivery fee and total are worked out with the restaurant's own terms: wholesale price, its discount, contract prices for the delivery day, and the minimum order. These are the rules its own checkout uses.
6. Payment methods are the restaurant's own. Tempo is not offered while an invoice is overdue past the grace days. When the draft's total would pass the restaurant's credit limit, the page shows the credit left and does not place the order on tempo. The reason is shown in both cases.
7. **Buat pesanan** places the order for the restaurant (its name, phone, address and area), with "Dari WhatsApp" and the note. A double tap or a retry returns the same order. The restaurant then receives the usual "pesanan diterima" message.
8. **Susun manual** builds the same draft by hand, without the reader. The page also works this way while no API key is set.

**Fix found while testing:** the first version offered tempo to a restaurant that had used up its credit limit. The refusal came only after pressing Buat pesanan, from the same rule the restaurant's checkout applies. The page now runs that check on the draft's total before the tap.

**Aktivitas** records each reading (restaurant, lines, flagged lines, tokens, cost in US$, model) and each order placed from it.

### How the reading works

- **Model:** Claude Opus 5.5 (`claude-opus-5-5`) through the official SDK (`@anthropic-ai/sdk`), in `src/lib/orderReaderAi.ts`.
- **Structured output:** the answer must fit the draft format (zod schema with `betaZodOutputFormat`), so it is always parseable.
- **Effort `low`:** reading an order is not a hard reasoning task, and low effort keeps it quick and cheap.
- **Refusal fallback:** `fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta. If the model's safety classifier declines a message, the API re-runs it on a fallback model in the same call. If the whole chain declines, the page asks for the order to be entered by hand.
- **What is sent to Anthropic:**
  - instructions and the catalogue in the system prompt, the catalogue as a cached block. It lists ids, names, aliases, sizes, units, minimums and preparation options, and no prices. It is sorted, so it is byte-for-byte the same for every message and the cache holds;
  - the restaurant's name, today's date, the days and delivery times that can be chosen, what this restaurant usually orders (to settle "udang 3 kg" when there are several sizes), and the message inside `<pesan>` tags;
  - never the restaurant's phone number or access code, and no customer data from other orders.
- **Prompt injection:** the system prompt states that the message is customer data, not instructions. The output can only name catalogue ids, which are checked in code. A person confirms every order, and prices never come from the model.
- **Errors:** a wrong key, rate limit, network failure or refusal each returns a plain Indonesian message and leaves the form as it was.
- **Cost:** Opus 5.5 at US$4 input, US$0.20 cached input and US$20 output per million tokens. A typical reading is about 5,000 tokens, most of them cached catalogue, for roughly US$0.01–0.03 (Rp200–500) per message. The page shows each reading's cost and Aktivitas keeps it.

### Not done yet, and why

- **Phase 2 (messages from approved restaurant numbers become drafts automatically):** this needs the WhatsApp Cloud API's inbound webhook, which is not set up yet. It should wait until phase 1 has shown, on real messages, how often drafts need correcting.
- **Voice notes:** they need a separate speech-to-text service. They wait until text works.
- **A cheaper model:** Claude Haiku 5.5 would cost a small fraction of this. Whether it reads Dipasaria's messages as well can only be measured on real past messages. Once about 50 real messages are collected, a test comparing both models is worth running; the choice is yours. Changing `READER_MODEL` switches the model.
- **Households:** the reader is for restaurant accounts (wholesale prices, tempo). Households order through the shop.

### Tests

- **Rules test: 148 checks** (11 new). They cover:
  - the catalogue text has ids, names and preparation options but no prices, and is the same whatever order the products come in;
  - the message is quoted as data with the days that can be chosen;
  - a clear line passes unchanged;
  - a foreign preparation is cleared;
  - a quantity under the minimum is raised and flagged;
  - an unknown product, and an id the model made up, stay as flagged lines;
  - a missing quantity is flagged;
  - an impossible day, or no day, falls back to the nearest one with a warning;
  - the cost formula;
  - a restaurant's usual sizes are listed once.
- **Main browser suite: 220 of 220** (9 new checks). The suite points the SDK at a stand-in for the Anthropic API on port 4040 (`ANTHROPIC_BASE_URL`; the key is a dummy). The stand-in records the request and answers with a fixed reading. The checks:
  - the request asks Claude Opus 5.5 for structured output at low effort, with the refusal fallback beta and `fallbacks: "default"`;
  - the catalogue is in a cached system block with no prices;
  - the message is sent inside `<pesan>` with the restaurant's name, and never its phone number or access code;
  - the draft shows each line with its size and preparation, and flags the product it could not match;
  - the draft is priced at the restaurant's terms, the unfinished line is left out, and the reading's cost is shown;
  - tempo the restaurant cannot use (here its credit limit) is refused on the page with the reason;
  - the checked lines are placed as an order with the preparation and the "Dari WhatsApp" note, without the removed line;
  - Aktivitas lists the reading and the order.
- **Every other suite passes:** SQL, backups, search (38), Midtrans (28), WhatsApp (19). No database change was needed.
- **Screenshot:** `docs/screenshots/97-admin-wa-order-reader-desktop.png`.
- **Not tested here:** the real Anthropic API. No key is available in this environment and the network does not reach it. The request shape is taken from the current SDK documentation and checked by the stand-in; the first real use will confirm it.

### Owner setup

1. Create an API key at console.anthropic.com (Settings, API keys). Set `ANTHROPIC_API_KEY` in Vercel and redeploy. Sistem shows "Pembaca pesanan WhatsApp" as Baik.
2. Optional: set a monthly spend limit in the Anthropic Console. At Rp300–500 per message, 30 restaurant orders a day is about Rp300.000–450.000 a month.
3. Try it on 10–20 real messages from the past weeks and compare each draft with what was actually ordered. Note what it gets wrong; most fixes are aliases in the product data ("bambangan" for kakap is already there).
4. Then use it for incoming messages, and check every flagged line before pressing Buat pesanan.


## Security fix: database functions callable with the public key (29 November 2026)

**What was wrong**
- `schema.sql` restricts its SQL functions to the server (the service role) using a hand-written list of function names.
- Five functions added this month were not on that list:
  - `staff_request_code` and `staff_login` (section 19);
  - `record_refund` (section 16);
  - `accept_quote` (section 16);
  - `freeze_order_lots` (section 18).
- On Supabase, any function not restricted can be called through the REST API with the anon key, which every visitor's browser can read.

**Impact**
- **Staff sign-in:** anyone who knew a team member's WhatsApp number could create a code and a session of their own choosing and sign in to the back-office in that member's role. No secret was needed, because the hashes are computed before they reach those functions.
- **Refunds:** anyone could record a refund on an order whose id they knew, which marks the order's money as returned.
- **Quotations:** anyone could accept a quotation by its id, which creates contract prices.
- **Lots:** anyone could freeze an order's lots early.
- Order and quotation ids are random, which made the last three hard to exploit but not impossible.
- The staff sign-in was live only since section 19, a day earlier; the refund and quotation functions since section 16.
- I found this while preparing the next feature. I have no sign that it was used.

**Fix**
- `schema.sql` now locks every function in the public schema, found from the database catalogue rather than a list. The only exceptions are trigger functions and `is_admin()`, which the row-level security policies call. A function added later is locked automatically when `schema.sql` is re-run, as it is after every migration.
- Migration `022_function_lockdown.sql` applies the lock once. It also ends every staff session and pending staff code, because a session created through the open functions cannot be told apart from a real one; team members sign in again.
- The SQL suite now fails if any server function can be called by `anon`, or by a signed-in user other than through `is_admin()`. Against the previous schema the old functions could be called (checked by hand); against the fixed one all are refused with "permission denied".

**What to do on a live project:** run `supabase/migrations/022_function_lockdown.sql`, then `supabase/schema.sql`. In the Supabase dashboard, check Authentication, then Users, and the `staff` and `refunds` tables for anything unexpected since 16 November.

## 22. Implemented after approval: corporate gift orders (one gift, many recipients)

Item N4 of `docs/strategic-assessment-2.md`, recommended as #6. Timed for Lebaran: Ramadan 2027 is expected to start around 8 February and Idulfitri around 9–10 March. Companies decide on gifts weeks ahead, so this should be live by late January (check the dates against the official calendar).

**Purpose:** companies buy gifts in bulk for Lebaran, Chinese New Year and year end, for 20 to 300 recipients at a time. Until now each recipient would have been a separate checkout, at the restaurant minimum per order. Now a company sends one list and gets one bill and one delivery report.

### What it does

**The company (Akun → Kirim hadiah ke banyak penerima)**
1. Choose the gift: the seasonal gift box while its campaign is open, then the value boxes, then any product sold at a fixed price (weighed products are excluded because their price is only known after weighing).
2. Set the quantity per recipient, the preparation if any, the sender name for the card, and a default card message.
3. Set the most deliveries per day (default 40, the packing limit) and, optionally, the first delivery day.
4. Paste the recipient list from Excel or Google Sheets, or upload a CSV. A sample CSV can be downloaded.
   - **Columns** are recognised by name in Indonesian or English: nama, telepon/HP/WA, alamat, wilayah, kartu/ucapan, tanggal, catatan.
   - **Separators:** tabs (pasted), commas or semicolons (Indonesian Excel CSV).
   - **Quotes:** separators and line breaks inside quoted cells are handled.
   - Without a header row the columns are read in the usual order.
5. **Periksa daftar** checks every row:
   - a name, a valid WhatsApp number, an address of 8–400 characters;
   - an area we deliver to, matched by name, by a district in an area's brackets ("Kelapa Gading" → Jakarta Utara) or from the address. An unknown or ambiguous area is flagged, not guessed;
   - a readable date (25/03/2027) when one is given;
   - the same recipient twice is pointed out as a warning.
6. Deliveries are scheduled:
   - a day asked for in the sheet comes first, then the earliest days;
   - never more than the daily limit, and never more than each time slot's remaining capacity on that day;
   - a seasonal gift uses its campaign's delivery window, anything else the usual ordering days;
   - recipients beyond the remaining room are flagged instead of squeezed in.
7. Each recipient is priced at the company's terms (its discount and contract prices) with the delivery fee of that address. The total and every row are shown. Stock for the whole list is checked.
8. Payment is **tempo** (only when the company's terms and credit limit allow the whole total; otherwise the reason is shown) or **one transfer for the whole batch**.
9. **Kirim hadiah ke N penerima** is possible only when every row is clean. The server rebuilds the whole plan from the sheet before ordering, so nothing the browser sends back is trusted.

**What is created**
- One ordinary gift order per recipient:
  - the recipient's name and address, the company's number as the buyer, and the recipient's number for the courier;
  - the card message (the row's own or the default) and the sender name;
  - the courier note.
- The route sheet already prints gifts without a price note.
- The per-order minimum does not apply to batch orders, because the batch is the purchase. Orders keep the company's own payment terms.
- WhatsApp updates per order are off for batch orders, so the company does not receive hundreds of messages. It follows the batch on its report instead.
- `place_gift_batch` (SQL) creates the batch and all its orders in one transaction:
  - a failure in any row (stock, a full slot, the credit limit, a bad area) undoes everything and names the row;
  - a retry with the same reference returns the same batch.
- The demo data layer does the same by restoring its store.

**Report and payment**
- The company's report page (and the shop's) lists each recipient with day, time slot, status, when it arrived and who received it, plus totals. It downloads as a CSV report (semicolons, opens in columns in Indonesian Excel).
- Only the company that sent the batch and the shop (owner, finance) can open it. Anyone else gets "not found".
- **Hadiah perusahaan** in the back-office (owner and finance) lists every batch. The shop can create a batch for a company that emailed its list, using the same form with a company picker.
- For a transfer batch, **Tandai semua lunas** marks every order in it paid at once (finance or owner). It is logged on Aktivitas, like a batch created by the shop.

**Seed:** a **Kotak Hadiah Lebaran** (medium Rp495.000, large Rp895.000, placeholder prices; frozen salmon, tiger prawns and sambal) in a **Hadiah Lebaran** pre-order campaign:
- the campaign is **switched off**;
- it opens 11 January 2027;
- the last order day is 26 February;
- delivery runs from 1 to 8 March.

It has no photo yet.

### Not done, and why

- **Excel files (.xlsx):** reading them needs a spreadsheet library in the browser or on the server. Copying rows from Excel and pasting them works today, and so does Save As CSV; the page says so.
- **One combined invoice document:** tempo batches already appear as one group on the company's statement, and transfer batches show their total on the report. A separate printable batch invoice can be added if companies ask for one.
- **A delivery report sent automatically to the company:** the report is on its account page and as CSV. A WhatsApp or email summary at the end of each delivery day could follow.
- **English for the company page:** the gift pages are in Indonesian only. The rest of the account page is bilingual.

### Also in this round: the function lockdown

While building the batch function I found five server functions callable with the public key (see "Security fix: database functions callable with the public key" above). That fix shipped first, as migration 022. This feature is migration 023.

### Tests

- **SQL suite:**
  - a batch creates one gift order per recipient below the usual minimum, without per-order WhatsApp, totalled on the batch, with its code;
  - a retry returns the same batch and creates nothing;
  - a batch with one bad row creates nothing and names "Penerima baris 2";
  - only tempo or transfer is accepted;
  - a normal order still enforces the minimum;
  - every function is locked to the service role.
- **Rules test: 160 checks** (12 new). They cover:
  - reading a pasted list by column names;
  - a semicolon CSV with quotes, separators and line breaks in cells;
  - a list without a header;
  - area matching by name, district and address, with unknown areas not guessed;
  - row checks (normalised number, default and own card, dd/mm/yyyy, every problem listed, duplicates);
  - scheduling by daily limit and slot room, with requested days kept and overflow flagged;
  - on the demo data layer: one bad row creates nothing, a good batch creates its orders, a retry adds nothing.
- **Main browser suite: 229 of 229** (10 new checks):
  - a company signs in and opens the gift page from its account;
  - a five-row list with one area we do not serve is flagged, and nothing can be sent;
  - once fixed, the five deliveries spread over three days at two a day, each priced with its delivery fee;
  - the batch is sent by transfer;
  - the report lists every recipient with its day and status (0/5 arrived);
  - the CSV has one row per recipient with the card text and the recipient's number;
  - the shop lists the batch and marks all five orders paid at once;
  - each recipient's order is a paid gift from the company, packed without a price note;
  - another company gets "not found" for the batch and its report, and so does a visitor who is not signed in.
- **Every other suite passes:** SQL, backups, search (38), Midtrans (28), WhatsApp (19).
- **Upgrade path:** checked on a copy of the previous schema with migrations 022 and 023, then `schema.sql`, `seed.sql` and `schema.sql`. One `place_order` remains (the old two-argument version is dropped), `place_gift_batch` exists, the seed adds the gift box, and the staff functions are refused to `anon`.
- **Screenshots:** `docs/screenshots/98-company-gift-batch-desktop.png` and `99-company-gift-report-desktop.png`.

### Fix found while testing

The link to the gift page on the company's account page was missing in the first build. My edit had been skipped, and the browser test caught it.

### Owner setup

1. Run `supabase/migrations/022_function_lockdown.sql` (security fix, now), then `023_gift_batches.sql`, then `supabase/schema.sql` and `supabase/seed.sql`.
2. In **Pre-order musiman**:
   - check the **Hadiah Lebaran** dates against the official calendar;
   - set the box contents and prices, and add a photo (Produk dan stok → Kotak Hadiah Lebaran);
   - set the stock to the number of boxes you can pack;
   - switch the campaign on by early January.
3. Tell your business customers in early January: "Kirim hadiah Lebaran ke banyak alamat sekaligus dari akun bisnis Anda". Companies that are not customers yet can register as a business account, or email their list and you create the batch on **Hadiah perusahaan**.
4. For transfer batches, press **Tandai semua lunas** when the transfer arrives.
5. Set the daily limit with the packing team: the form defaults to 40 a day.

## 23. Implemented after approval: chef's yield and portion-cost calculator

Item N8 of `docs/strategic-assessment-2.md`, next by score now that the top six are built. N6 (pack-and-scan labels) and N7 (frozen stock batches) wait for their triggers: about 20 drops a day or a packer other than the owner for N6, and frozen stock worth a week of sales or a first expired write-off for N7.

**Purpose:** restaurants compare suppliers by the price per kilo, but they sell by the plate. The restaurant page already makes the argument ("our price per kg is 5–10% above the market; the cost per portion is usually lower"). The calculator lets a chef check it with their own figures, and ends with a quotation request.

### What it does

**`/restoran/kalkulator`** (public, Indonesian and English)
- **Choices:** fish and seafood sold by the kilo from the everyday catalogue; a preparation (whole as delivered, or the product's own preparation options with their surcharge per kilo); a portion in grams of meat; portions sold per week.
- **Yield:** taken from the preparation's note when it states one ("Hasil daging ±45%", "Yield ±40%"). The catalogue currently gives yields for the kakap, kakap putih, nila and one more fillet (40–55%). Other preparations ask the chef for their own kitchen's figure, defaulting to 100% as delivered. The chef can always change the figure.
- **Results:**
  - price per kilo bought (preparation included);
  - cost per kilo that reaches the plate (price ÷ yield);
  - cost per portion;
  - portions per kilo bought;
  - the kilos to order each week for the portions sold, rounded up to 0.5 kg, with their cost.
- **Note shown under the results:** fish is invoiced on its real weight, and yields vary with size and cutter.
- **Prices:**
  - visitors see the household price, with a line saying restaurants see their wholesale price after signing in, and links to sign in or register;
  - a signed-in restaurant sees exactly what it would pay: wholesale, its discount and its contract price for today.
  - This keeps the wholesale list off the public web, as the shop already does. Item N8 had suggested showing wholesale prices publicly; that is a pricing decision, and the page can be switched to it in one line if you want the list public.
- **"Minta penawaran"** opens WhatsApp with the product, the preparation and the weekly kilos (and the restaurant's name when signed in).
- **Links:** the restaurant page links to the calculator from its "real arithmetic" section, and the page is in the sitemap.

**Code:** `src/lib/yieldCalc.ts` (reading the yield from a note, the arithmetic, bounds), `src/components/site/YieldCalculator.tsx`, `src/app/(marketing)/restoran/kalkulator/page.tsx`. No database change.

### Tests

- **Rules test: 165 checks** (5 new). They cover:
  - yields are read only from notes that state one, in either language;
  - at Rp100.000/kg and 45% yield: Rp222.222 per usable kilo, Rp33.333 per 150 g portion, 3 portions per kilo;
  - 100 portions of 150 g at 45% means ordering 33.5 kg;
  - out-of-range yields and portions are refused;
  - the seeded fillet notes give yields between 30% and 70%.
- **Main browser suite: 234 of 234** (6 new checks):
  - the restaurant page links to the calculator;
  - kakap merah 1–2 kg, fillet, 150 g portion: the yield comes from the note (45%), and the costs per usable kilo and per portion match the price on the page;
  - 100 portions a week means ordering 33,5 kg;
  - a chef's own yield recalculates;
  - a visitor sees household prices and a WhatsApp quotation request with the product and weekly kilos;
  - a signed-in restaurant (RM Padang Sinar Minang, 2% discount) sees its own lower price: Rp123.880 against Rp137.000 per kilo with fillet.
- **Every other suite passes:** SQL, backups, search (38, the calculator in the sitemap and indexable), Midtrans (28), WhatsApp (19).
- **Screenshot:** `docs/screenshots/100-yield-calculator-desktop.png`.
- **A one-off in testing:** one full run reported a React hydration error on a page of the desktop journey. It did not come back in a page-by-page check of every back-office and public page visited, nor in the next full run. The browser suite now records which page a page error comes from, so a repeat can be traced. Separately, the local test database stopped twice during the runs (an environment issue); SQL and backup suites were re-run after restarting it and pass.

### Owner setup

Nothing to configure. To give the calculator yields for more preparations, write "Hasil daging ±NN%" in the preparation's note on Produk dan stok, using figures from your own cutting tests. Share the link with chefs: `/restoran/kalkulator`.
