# Market intelligence (Intelijen pasar)

Back-office → **Intelijen pasar** (owner only) puts outside prices next to Dipasaria's own costs and sales and turns
the gaps into signals. Phases 1 to 4 of the plan in the shared doc "Dipasaria market intelligence platform" (22 December 2026).

## Screens

| Screen | What it shows |
| --- | --- |
| **Sinyal** | Signals of the day, each with its numbers, their source, date and kind, the reasoning and a confidence level; the freshness of each source; why some signals are still waiting for data |
| **Harga** | One product: every price level on one chart (landing, producer, wholesale, market, consumer, the buyer's auction notes, Dipasaria's own buying cost), the latest values with source and date, prices per province and per port, and a form to log the Muara Baru auction price |
| **Musim** (phase 2) | Each measure by calendar month, one line per year, with each year's lowest and highest month: fish landed (tonnes), implied landing price (value ÷ volume, an estimate), vessel arrivals, kembung consumer price, chicken and egg prices at producer and traditional-market level |
| **Peta** | Fishing ports on an OpenStreetMap base, coloured by this month's landing price of a chosen species; optional sea-surface-temperature layer (phase 2); suppliers from the directory that have coordinates; a "Jadikan prospek" link per port; chicken and egg producer prices by province |
| **Pemasok** (phase 2) | The supplier directory: current suppliers and prospects with products, place, contact, capacity, certificates as stated, status and notes; search and filters; what Dipasaria's own records say about each (purchases in 180 days, average cost per kg, certificate validity); names used in Belanja subuh that are missing from the directory |
| **Ekonomi** (phase 3) | Ten strategic foods (monthly national average, traditional markets) with the change on the month and on the year, and the median change labelled an estimate; reference prices set by regulation next to the latest national market price (three from Peraturan Badan Pangan Nasional 6/2024 come pre-filled; the owner adds, changes and removes them); Indonesia's exports and imports per year for fish (HS 03 and its main headings), poultry meat (0207) and eggs (0407) with US$ per kg |
| **Data** (phase 3) | Every series held for one source and commodity, with a chart and the latest value, date and data class per series; CSV downloads of the values (with source and link on every row), the supplier directory and the trade table. Text cells are made inert so a spreadsheet does not run them as formulas |
| **Proyeksi** (phase 4) | For each followed national daily price: where it is likely to be in 7 days, the range where about 8 in 10 past outcomes fell, the method used and its back-test, and whether last week's range held. Series with too little history are listed with the reason. Below, the record of what happened between this calendar month and the next in earlier years (a record, not a projection) |
| **Peringatan** (phase 4) | Price alerts the owner sets on one daily price (a national series or an own auction note): at or past an upper or lower limit, a move of N% in 7, 14 or 28 days, a new high or low in 28, 90 or 365 days, or a move outside the range projected a week earlier. What fired in the last 30 days, where alerts are sent, and the weekly summary |
| **Sumber data** | The sources, the collection log of the last 14 days, a "collect now" button, the transport-cost assumption, and which outside commodity each product is compared with |

## Sources (all checked live on 22 December 2026)

| Source | Data | Feed used |
| --- | --- | --- |
| KKP PIPP, pipp.kkp.go.id | Landing price per species (≈200 daily, ≈470 monthly), nationally and per port; monthly landing volume (kg), value (Rp) and vessel arrivals for the last two years; ports with coordinates | The site's own JSON feeds under `/beranda/` (no key) |
| Bank Indonesia PIHPS, www.bi.go.id/hargapangan | Broiler meat (`com_7`) and eggs (`com_10`) at producer, wholesale, modern and traditional market level, national and by province, daily; national monthly averages since 2024 (`GetGridDataDaerah`, collected on first run and on Mondays) | `WebSite/TabelHarga/GetGridDataKomoditas` (no key) |
| Kemendag SP2KP | National daily consumer price, two years of history, for kembung (30), chicken (27), eggs (25), wet shrimp (40) and eight staple foods. Every code was read by name from Kemendag's own list (`master/api/variant/<code>`, 29 December 2026). Tongkol, teri and bandeng are on the list but had no recent national price | `api-sp2kp.kemendag.go.id/report/api/hnt/history-series` |
| NOAA OISST via CoastWatch ERDDAP | Daily sea-surface temperature and its anomaly, every eighth 0.25° cell (2°) over Indonesian waters (~190 sea cells), kept as one map layer. Public domain | `griddap/ncdcOisst21NrtAgg_LonPM180.json` (no key) |
| UN Comtrade | Indonesia's yearly exports and imports by HS code with the world, value (US$) and net weight, for the last three complete years | `public/v1/preview/C/A/HS` without a key: one year per call, one call a second, and about three calls before a pause of roughly 20 minutes (measured 23 December 2026). With `COMTRADE_API_KEY` (free at comtradeplus.un.org) the keyed `data/v1/get` endpoint is used |
| BPS WebAPI (only with `BPS_API_KEY`) | National headline indicators with their latest value (inflation among them), and up to four production tables each for the subjects Perikanan and Peternakan, last five periods | `list/model/indicators`, `subject`, `var`, `th` and `data` under `webapi.bps.go.id/v1/api`, key in the address |
| Bank Indonesia PIHPS, food categories | Ten strategic foods (`cat_1` to `cat_10`), national monthly average at traditional markets since 2024 | `GetGridDataDaerah` with `tipe_laporan=3` |
| Dipasaria | Buying cost per kg (Belanja subuh), demand per product (orders), auction prices logged by the buyer | The shop's own database |

None of the three publishes API terms. Values are only shown inside the back-office, always with the source's name and
link. **Bank Indonesia PIHPS is switched off since 29 December 2026:** its site answers automated requests with "Akses Ditolak", from Netlify and elsewhere, and that refusal is respected. `PIHPS_ENABLED=1` turns it back on; set it only once Bank Indonesia has given permission. What this costs: producer, wholesale and provincial prices for chicken and eggs (so no producer reference check, no producer-to-Jakarta spread signal and no province list on Peta). Chicken, egg and food consumer prices come from Kemendag instead. Not used: Bapanas (does not answer outside Indonesia), Global Fishing Watch (non-commercial licence),
Open-Meteo marine (free tier is non-commercial), KKP Market Intelligence (its data stopped on 9 June 2026), BMKG wave forecasts (www.bmkg.go.id refuses requests from cloud servers and its marine site has no open data feed; the map links to BMKG's forecast page instead). There is no public national list of fish suppliers, processing plants or NKV units with contacts, so the supplier directory is filled by the owner.

## Labels

Every value carries a **kind** (internal record, official statistic, market observation, estimate, projection), the
**date the source gives** (`as_of`) and when it was **collected** (`fetched_at`). A value older than twice its source's
rhythm (daily: 4 days, monthly: 62 days) is shown as **Basi** (stale) and never used in a signal.

## Collection

`.github/workflows/intel.yml` runs on GitHub Actions at 18:10 Jakarta time, and again at 20:10 for anything that
failed (free for a public repository; it replaced a Netlify scheduled function, whose waiting cost server time on the
free plan). It calls `/api/cron/intel` (bearer `CRON_SECRET`) until nothing is left. Each call runs small tasks (one
outside request each) within about 9 seconds and reports what is left. A task that worked today is skipped; one that
failed is retried up to 3 times a day, failures last, so one broken source cannot block the others (an empty answer counts as a failure: a source asked before it has today's figures answers with nothing). The workflow also
fetches PIPP's volume feed, which takes ~17 seconds, and posts it to `/api/cron/intel?task=pipp:volume`. PIHPS and SP2KP
series are backfilled the first time (PIHPS 120 days, SP2KP two years); PIPP only offers today's figures, so its history builds up daily.
Every parser checks the response shape and stops with a readable error (shown under Sumber data) rather than saving
numbers it does not understand.

## Signals (src/lib/intel/signals.ts)

| Signal | Rule | Confidence |
| --- | --- | --- |
| Price move | A linked national daily price at least 10% (landing) or 5% (chicken, eggs, consumer) from the median of the previous 4 weeks, with at least 8 values | Medium with 15+ values, otherwise low |
| Own cost | Dipasaria's average buying cost per kg over 14 days (2+ purchases) against PIPP's national monthly landing price (flag at ≥ +50% or ≤ −10%) or PIHPS Jakarta wholesale (≥ +15% or ≤ −5%) | Low for fish (sizes differ), medium for chicken and eggs |
| Spread, chicken and eggs | Cheapest producer province within a day's drive (Banten, Jawa Barat, Jawa Tengah, DIY, Jawa Timur, Lampung) against Jakarta wholesale, minus the transport assumption (default Rp2,000/kg); shown at Rp3,000/kg or more | Low (an estimate) |
| Spread, fish ports | The cheapest Java port at least 25% under the median of Java ports reporting the species this month (3+ ports; values 3× away from the middle port dropped as likely data slips); at most 3 | Low |
| Demand | Quantity ordered in the last 4 weeks against the 4 before (5+ orders), at ±25% or new demand | High (internal records) |

## Setting up

1. Run `supabase/upgrade-2026-12-intel.sql` once in the Supabase SQL Editor, then `supabase/upgrade-2026-12-intel-2.sql` for phase 2 (see `docs/supabase-setup.md`). Until the second file has run, Pemasok shows a notice and the map has no temperature layer; everything else works. Then `supabase/upgrade-2026-12-intel-3.sql` for phase 3, and `supabase/upgrade-2026-12-intel-4.sql` for phase 4 (until it has run, Peringatan shows a notice; Proyeksi needs no table). Until the third file has run, the reference-price and trade panels on Ekonomi show a notice; the food table and the Data screen work without it.
2. Open Intelijen pasar → Sumber data and press **Ambil data sekarang** until nothing is left, or wait for the evening run.
3. Check the suggested product links under Sumber data and save them (or change them).

## Tests

`npm run test:rules` checks the parsers on real responses saved on 22 December 2026 (`scripts/fixtures/intel/`), the
link suggestions, every signal rule and the runner. The browser suite runs the whole collection from the same files
(`INTEL_FIXTURES_DIR`) and walks through the four screens.

## Phase 3 notes

- **A signal from reference prices:** a national market price at least 3% below a floor (buying from producers) or above a ceiling (selling to consumers) becomes a signal that shows both numbers and the regulation. Out-of-date market prices are shown with a "Basi" badge and get no verdict.
- **Left out on purpose:** the live-bird producer reference price of Perbadan 6/2024 (Rp25,000/kg), because no collected series measures live birds (PIHPS's producer price is for meat); KKP's fish benchmark prices, which differ per port.
- **Not available without a key:** the official CPI and production statistics (BPS Web API, free key from webapi.bps.go.id/developer); Comtrade partner countries and monthly data. Not reachable from servers at all: Bank Indonesia's exchange-rate and policy-rate pages.
- **Trade schedule:** a missing older year is asked for daily until it arrives; last year's figures during the first fill and then on Mondays, because they are published late and revised.

## Phase 4 notes

**Projections (`src/lib/intel/forecast.ts`).** Seven plain methods ("the price stays the same", a mean of the last five values, two exponential smoothings, three trend lines) each project 7 days ahead from many past days. The first half of those trials picks the method; the second half, which took no part in the choice, scores it. A method replaces "stays the same" only if it removes at least 5% of that error on the held-out half. The range is where 8 in 10 held-out outcomes fell, stretched to include the projected value. A direction is named only when the whole range lies on one side of today's price, the held-out half has at least 60 trials, and the method's past calls of 0.5% or more were right at least 6 times in 10 (at least 10 calls). Needs 60 daily values; nothing is projected from out-of-date or non-daily history.

Measured on real data on 23 December 2026: two years of kembung (480 values) and a year of chicken and egg prices at producer and traditional-market level. "Stays the same" won on every series; the 8-in-10 range held 174 of 220 times (79%; per series 69% to 91%); no wrong direction was called. So for these prices the useful output is the range, not a direction, and the screen says so. Fish landing prices have been collected only since December 2026 and get projections after about three months.

**Alerts (`src/lib/intel/alerts.ts`, `after.ts`).** Rules are checked when the daily collection has nothing left to collect (the GitHub workflow's last call, about 18:10 WIB) and by "Periksa sekarang"; no extra scheduled job. A rule fires once when its condition becomes true and is armed again when it stops being true; one event per rule per day; out-of-date values give no verdict. Events are always recorded in the back-office and, when `ALERT_WEBHOOK_URL` is set, posted to the same Telegram, Slack or Discord channel as the morning brief. "Outside the range" allows 0.5% past the edge.

**Weekly summary.** Deterministic text from the stored values: the five largest week-on-week moves among followed national prices (1% or more), alerts of the last 7 days, and any projection that names a direction. Always shown on Peringatan; posted to the chat channel on Mondays after the collection, once.

**Signal.** A projection becomes a signal (low confidence, labelled a projection) only when it names a direction.

## BPS connection

Off until `BPS_API_KEY` is set in the site's environment; then it runs with the daily collection, each list when it is missing and again on Mondays (a few dozen requests a week). Shown on Ekonomi under "Statistik resmi BPS" with the attribution line BPS requires.

- **Not yet tried with a real key.** It was written from BPS's published API description (read 23 December 2026) and tested against the examples in it; the first live collection is the real test. Failures appear in the collection log on Sumber data and affect nothing else.
- **Terms that matter (read 23 December 2026):** the key is secret and travels in the address, so no address is logged or shown; business use needs BPS's approval (the owner registered the application as Business/Commercial and is asking dataweb@bps.go.id for written confirmation); screens carry "Layanan ini menggunakan API Badan Pusat Statistik (BPS)."; requests must stay light.
- **Chain:** indicators; subjects matching Perikanan or Peternakan; the tables of each subject; then the numbers of tables whose title starts with "Produksi". A later step appears once the one before it is stored.
- BPS's description lists no period for an indicator; the screen shows one when BPS sends it and says so when it does not.

## Collection failures

The GitHub workflow stays green when a single source fails, so each failed task is also printed as a warning on the run; Sumber data lists the same failures. A source that lists the same port twice (KKP does for PP Masami) is saved once per series and date.
