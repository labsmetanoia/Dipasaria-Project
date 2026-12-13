# Launch readiness: response to the assessment of 5 December 2026

**Basis:** "Dipasaria Business Platform: Launch-Readiness Assessment" (31 pages, 5 December 2026), checked against the code on branch `claude/amazing-cori-ggmx09`.
**Its verdict:** NO-GO for a public launch; GO for an invite-only pilot with 3–5 restaurants once Gate 1 is done. I agree with the verdict and with almost every finding. This document says, finding by finding:
- what was changed in the platform;
- what already existed (the assessor reviewed the public site only, so several back-office tools were invisible to them);
- what only the founder can do.

---

## 1. Reading of the feedback

The assessment makes three points that matter more than any single defect.

1. **The site promises more than one person can deliver.** It offers three delivery windows, seven days a week, five zones and 54 products. The dawn kitchen route is feasible. The extra household waves, Sundays and far zones are not (R6, R7). This is a scope problem, not a code problem. The answer is to switch things off, not to build more.
2. **Trust is the product, and the site currently spends it.** A placeholder WhatsApp number, claims of existing customers and routes, stock photos presented as the product, and no seller identity or terms (R1–R4, R9). Each is small. Together, they make a careful buyer doubt everything else, including the parts that are genuinely strong: species names, size grades and per-kg pricing on the weighed weight.
3. **The strongest feature is one the platform almost had.** A photo and weight of the customer's own fish, sent with the final invoice, is what no marketplace seller or wet market offers (section 5 of the assessment, and Gate 2). The weighing step and the final invoice already existed. Only the photo per order line was missing.

Priorities follow from this.
- **First:** everything that makes the site say only what is true, on the cheapest path to a paid pilot order (Gate 1).
- **Second:** the weighing photo, the search fix and correct minimum quantities, which turn the platform's differentiators into something a customer can see.
- **Last:** everything else, which waits for real orders.

---

## 2. Finding by finding

| # | Finding | What was done | Status |
|---|---|---|---|
| R1 | WhatsApp number is a placeholder | On a live site, the placeholder number (`6281100000000`) is never shown and never linked. This covers the header, footer, floating button, /kontak, the yield calculator, order tracking and the account page. Where WhatsApp would appear, the site shows nothing or a plain "being set up" note. Store structured data leaves the number out. **Sistem** fails a check until a real number is saved. | Code done. **Founder:** save the real WhatsApp Business number in Pengaturan, then tap every WhatsApp link once. |
| R2 | Claims of existing customers and routes | Copy rewritten as a plan or a commitment:<br>• /belanja story: "Kami memulai dengan satu rute…";<br>• /tentang: "starting with one route and will grow route by route";<br>• product-page banner: "Pedagang ikan untuk dapur profesional";<br>• the "most often ordered" grid is gone, since nothing has been ordered yet.<br>The about, household and product FAQ pages no longer quote fixed delivery hours. They list the windows switched on in the back-office. | Done. **Founder:** add real testimonials after the pilot, with permission. |
| R3 | Photos may not match the species | Product photos bundled with the site carry an "ilustrasi" / "illustrative photo" caption on the product page. A photo uploaded in the back-office does not. | Done. **Founder:** photograph the launch range at the auction and packing table. The caption disappears product by product as you upload. |
| R4 | Demo text on the admin login | The login page shows the demo hint only in demo mode. Demo mode cannot run when Supabase is configured, which was already true. The page is `noindex`. | Done. Admin two-step login: see section 4. |
| R5 | No anti-spam | Already built. Cloudflare Turnstile sits on checkout, business registration, business sign-in and household sign-in, with rate limits by phone and IP (migration 005). The contact form opens WhatsApp in the visitor's own app and sends nothing to the server, so it cannot be spammed. Turnstile is off only because its keys are not set. | **Founder:** create a free Turnstile widget for dipasaria.com and set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Netlify. **Sistem** shows when it is on. |
| R6 | Promises exceed solo capacity | New: **weekdays without deliveries** (Pengaturan → "Hari tanpa pengiriman"). A closed day disappears from:<br>• checkout dates;<br>• the header's "next delivery" line;<br>• standing orders and the weekly box.<br>The database refuses orders for that day too. `supabase/pilot-scope.sql` sets the pilot scope in one step:<br>• one area (Jakarta Utara);<br>• kitchen window 05:00–08:00 for 12 drops;<br>• midday household window for 8 drops;<br>• afternoon window off;<br>• Sunday closed;<br>• 26 products.<br>It deletes nothing and includes an undo block. | Code done. **Founder:** read and adjust `pilot-scope.sql` (especially the product list and area), then run it. |
| R7 | Household free delivery from Rp 250k across zones | `pilot-scope.sql` raises household free delivery to Rp 400,000. Restaurants keep their own threshold. Fees per area were already editable. | **Founder:** run it. Set the final price from the measured cost per drop after four weeks (Gate 2). |
| R8 | Dead ends: WhatsApp login, weekly box, Trader's Pick contents | Three changes:<br>• The household sign-in hint at checkout, the weekly-box block on /rumah-tangga and the "Langganan kotak ini tiap minggu" button appear only when sign-in codes can actually be sent.<br>• A Trader's Pick box cannot be ordered unless this week's contents were written in the last 7 days. The product page says so instead of selling a mystery box, and the server refuses the order as well.<br>• **Sistem** warns when the contents are missing. | Done. **Founder:** write the box contents every week, or switch the box off. |
| R9 | No seller identity, terms or returns page | New pages:<br>• /syarat-ketentuan: terms of sale, Indonesian and English, 14 sections. The cut-off, payment window and guarantee window come from the live settings.<br>• /garansi-pengembalian: the 2-hour guarantee and refunds.<br>The footer carries the company name, NIB, NPWP and address, with links to both pages and the privacy notice. Checkout links to the terms. NIB and the full address are new fields in Pengaturan; NIB is checked for 13 digits. | Code done. **Founder:** enter the legal name, NIB and address. Have a lawyer read the terms before the public launch. |
| R10 | "Powered by Netlify" badge covers buttons | The badge cannot be turned off on Netlify's free plan. On Netlify the site now keeps 52 px free at the bottom of the screen. The WhatsApp button, the product page's sticky add-to-cart bar, the cart drawer and the back-office menu all sit above the badge. | Done. After a plan upgrade, set `HOST_BADGE_SPACE=0px` in Netlify and redeploy. |
| R11 | Search: "salmon fillet" finds nothing; `?q=` ignored | New search:<br>• matches word by word, in any order;<br>• gives names and aliases more weight than descriptions;<br>• forgives one typo ("salomn", "udnag");<br>• reads `?q=` on arrival and keeps the address bar in step, so a search can be shared or bookmarked. | Done. |
| R12 | Kakap 1–2 kg at a 0.5 kg minimum | The minimum for a whole fish sold by the kilo is now one fish at the lower bound of its grade (1 kg for 1–2 kg fish; 3 kg for 3–5 kg). Migration 024 updates the starter sizes on the live database, and only where nobody has edited them. The back-office refuses to save a smaller minimum. | Done. |
| R13 | Fresh produce (limes, peeled garlic) | `pilot-scope.sql` leaves both out of the launch range. Recipe "add everything" buttons skip a switched-off product, so recipes keep working. | **Founder:** run `pilot-scope.sql`. |
| R14 | Slow, uncached catalogue pages | Not changed. Every shop page reads the visitor's session and cart cookie to show business prices, so caching full pages would risk showing one customer another's prices. Images were already resized for phones (390 px upwards, AVIF/WebP, 30-day cache). | Deferred; see section 4. |
| R15 | Auction supply variability | Already built: substitution choice per order line, the buying list, the purchase and shrinkage log, and restock alerts. | **Founder:** name the two backup collectors and test one on an auction day (Gate 2). |
| R16 | Halal and cold-chain claims need records | Already built (migration 019): a lot code per purchase, carried onto every order line; lot photos; the temperature of each order at packing and at dispatch; and supplier documents such as halal and NKV certificates. | **Founder:** use it from the first morning. |
| R17 | Personal data handling | Privacy notice extended with a retention section, describing what is kept and for how long as the platform actually works, and a breach section: notice within 3×24 hours (UU 27/2022). Staff logins with roles and an activity log already existed (migration 020), so admin access can be limited per person. | Done. **Founder:** give each helper their own login with the smallest role. |

### The feature that matters most: the weighing photo (Gate 2)

When packing, each weighed line of an order now has a **Foto timbangan** button in the back-office order view. It opens the phone camera. The photo is shrunk on the phone (about 1280 px) so it uploads quickly at 04:30.

The customer sees the photo next to the final weight on their order page. The final-invoice WhatsApp template now says "Rincian dan foto timbangan per produk". The photo can be replaced or removed. Only staff with the weighing permission can upload. Checkout tells customers in advance that weighed items come with a photo and the final weight.

---

## 3. Gate 1 checklist (before the first paid pilot order)

| Gate 1 item | State |
|---|---|
| Real WhatsApp Business number everywhere; test each link | Code ready. **Founder:** enter the number, then test. |
| Remove or rewrite claims until true | Done. |
| Remove demo text from admin login; demo off in production; admin 2FA | Done, except 2FA (section 4). |
| Turn on anti-spam | Built. **Founder:** add the Turnstile keys. |
| Disable the Netlify overlay | Needs a paid plan. Buttons kept clear of it instead. |
| Seller identity, Syarat & Ketentuan, returns and guarantee terms | Pages done. **Founder:** enter NIB and address. |
| One route; no Sunday; no 15:00–18:00 window; capacity one rider can do | `pilot-scope.sql`. **Founder:** review, then run. |
| Hide products outside the launch range; remove fresh produce | `pilot-scope.sql`. |
| Minimum quantity per size grade | Done. |
| Hide WhatsApp-login and weekly-box entry points | Done. They reappear on their own once sign-in codes can be sent. |
| Three real end-to-end test orders | **Founder.** One restaurant order on terms, one household QRIS order, one weighed item with a substitution. Take each through buying list → weighing (with photo) → final invoice → payment → delivered. |
| Grading, packing, temperature and complaint standards (section 7.2) | **Founder.** A written document, not software. |

## 4. Deliberately not done, and why

- **Full-page caching (R14).** Prices depend on who is signed in: households, business accounts and contract prices. A cached page could show the wrong price to the wrong customer, and that would cost more trust than half a second gains. Revisit when real traffic shows load time is losing orders, by moving price display to the browser.
- **Admin two-step login (R4, Gate 1).** Recommended, but it needs a second channel the founder reliably has at 03:00 (an authenticator app). Staff logins already have strong passwords, rate limits, roles and an activity log. Build it before a second person gets the owner role.
- **The root address redirect.** dipasaria.com sends visitors to the shop. The assessor did not flag it, and changing it would move every indexed address.
- **Reorder reminders and referral credit.** Both are useful once there are repeat customers. They add nothing to a 3–5 restaurant pilot.

## 5. Order of the founder's steps

1. **Supabase, before or right after merging:** run `supabase/migrations/024_launch_readiness.sql`, then re-run `supabase/schema.sql`. The new code reads the new columns.
2. Pengaturan:
   - the real WhatsApp number;
   - the bank account;
   - legal name, NIB, NPWP and full address;
   - Sunday as a day without deliveries, if you are not running `pilot-scope.sql`.
3. Netlify: the Turnstile keys, then a new deploy.
4. Read `supabase/pilot-scope.sql`, adjust it, then run it.
5. Write this week's Trader's Pick contents, or switch the box off.
6. Check that **Sistem** shows no red lines.
7. Place the three test orders, with a weighing photo on each weighed line.
8. Invite the first 3–5 restaurants.

## 6. Tests

- **Rules:** `npm run test:rules`, 179 checks. New checks cover search, grade minimums (including that the seed data follows them), closed Sundays at checkout and in the header, current Trader's Pick contents, the placeholder number and the delivery windows text.
- **Database:** `npm run test:sql`. New checks cover a closed weekday being refused by `place_order` and the stored whole-fish minimums. The upgrade was rehearsed on a copy of the current schema: migration 024, then `schema.sql`, then `seed.sql`, then 024 again.
- **Browser:** `scripts/test-e2e.cjs`. New steps:
  - a weighing photo uploaded in the back-office and shown on the customer's order page;
  - the terms and guarantee pages and the footer identity links;
  - `?q=salmon%20fillet` finding the salmon fillet and the address following the query;
  - the illustrative-photo caption;
  - an admin login page without demo text.
