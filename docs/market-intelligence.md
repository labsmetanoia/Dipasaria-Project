# Market intelligence (Intelijen pasar)

Back-office → **Intelijen pasar** (owner only) puts outside prices next to Dipasaria's own costs and sales and turns
the gaps into signals. Phases 1 to 3 of the plan in the shared doc "Dipasaria market intelligence platform" (22 December 2026).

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
| **Sumber data** | The sources, the collection log of the last 14 days, a "collect now" button, the transport-cost assumption, and which outside commodity each product is compared with |

## Sources (all checked live on 22 December 2026)

| Source | Data | Feed used |
| --- | --- | --- |
| KKP PIPP, pipp.kkp.go.id | Landing price per species (≈200 daily, ≈470 monthly), nationally and per port; monthly landing volume (kg), value (Rp) and vessel arrivals for the last two years; ports with coordinates | The site's own JSON feeds under `/beranda/` (no key) |
| Bank Indonesia PIHPS, www.bi.go.id/hargapangan | Broiler meat (`com_7`) and eggs (`com_10`) at producer, wholesale, modern and traditional market level, national and by province, daily; national monthly averages since 2024 (`GetGridDataDaerah`, collected on first run and on Mondays) | `WebSite/TabelHarga/GetGridDataKomoditas` (no key) |
| Kemendag SP2KP | National daily consumer price. Only kembung (variant 30) is used: its name was confirmed against KKP's dashboard, which republishes SP2KP. Other fish variants (bandeng 39?, tongkol, teri, udang) are **not** used until their names are confirmed | `api-sp2kp.kemendag.go.id/report/api/hnt/history-series` (no key) |
| NOAA OISST via CoastWatch ERDDAP | Daily sea-surface temperature and its anomaly, every eighth 0.25° cell (2°) over Indonesian waters (~190 sea cells), kept as one map layer. Public domain | `griddap/ncdcOisst21NrtAgg_LonPM180.json` (no key) |
| UN Comtrade | Indonesia's yearly exports and imports by HS code with the world, value (US$) and net weight, for the last three complete years | `public/v1/preview/C/A/HS` without a key: one year per call, one call a second, and about three calls before a pause of roughly 20 minutes (measured 23 December 2026). With `COMTRADE_API_KEY` (free at comtradeplus.un.org) the keyed `data/v1/get` endpoint is used |
| Bank Indonesia PIHPS, food categories | Ten strategic foods (`cat_1` to `cat_10`), national monthly average at traditional markets since 2024 | `GetGridDataDaerah` with `tipe_laporan=3` |
| Dipasaria | Buying cost per kg (Belanja subuh), demand per product (orders), auction prices logged by the buyer | The shop's own database |

None of the three publishes API terms. Values are only shown inside the back-office, always with the source's name and
link. Not used: Bapanas (does not answer outside Indonesia), Global Fishing Watch (non-commercial licence),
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

1. Run `supabase/upgrade-2026-12-intel.sql` once in the Supabase SQL Editor, then `supabase/upgrade-2026-12-intel-2.sql` for phase 2 (see `docs/supabase-setup.md`). Until the second file has run, Pemasok shows a notice and the map has no temperature layer; everything else works. Then `supabase/upgrade-2026-12-intel-3.sql` for phase 3. Until the third file has run, the reference-price and trade panels on Ekonomi show a notice; the food table and the Data screen work without it.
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
