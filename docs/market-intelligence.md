# Market intelligence (Intelijen pasar)

Back-office → **Intelijen pasar** (owner only) puts outside prices next to Dipasaria's own costs and sales and turns
the gaps into signals. Phase 1 of the plan in the shared doc "Dipasaria market intelligence platform" (22 December 2026).

## Screens

| Screen | What it shows |
| --- | --- |
| **Sinyal** | Signals of the day, each with its numbers, their source, date and kind, the reasoning and a confidence level; the freshness of each source; why some signals are still waiting for data |
| **Harga** | One product: every price level on one chart (landing, producer, wholesale, market, consumer, the buyer's auction notes, Dipasaria's own buying cost), the latest values with source and date, prices per province and per port, and a form to log the Muara Baru auction price |
| **Peta pelabuhan** | Fishing ports on an OpenStreetMap base, coloured by this month's landing price of a chosen species; chicken and egg producer prices by province |
| **Sumber data** | The sources, the collection log of the last 14 days, a "collect now" button, the transport-cost assumption, and which outside commodity each product is compared with |

## Sources (all checked live on 22 December 2026)

| Source | Data | Feed used |
| --- | --- | --- |
| KKP PIPP, pipp.kkp.go.id | Landing price per species (≈200 daily, ≈470 monthly), nationally and per port; monthly landing volume (kg) and value (Rp); ports with coordinates | The site's own JSON feeds under `/beranda/` (no key) |
| Bank Indonesia PIHPS, www.bi.go.id/hargapangan | Broiler meat (`com_7`) and eggs (`com_10`) at producer, wholesale, modern and traditional market level, national and by province, daily | `WebSite/TabelHarga/GetGridDataKomoditas` (no key) |
| Kemendag SP2KP | National daily consumer price. Only kembung (variant 30) is used: its name was confirmed against KKP's dashboard, which republishes SP2KP. Other fish variants (bandeng 39?, tongkol, teri, udang) are **not** used until their names are confirmed | `api-sp2kp.kemendag.go.id/report/api/hnt/history-series` (no key) |
| Dipasaria | Buying cost per kg (Belanja subuh), demand per product (orders), auction prices logged by the buyer | The shop's own database |

None of the three publishes API terms. Values are only shown inside the back-office, always with the source's name and
link. Not used: Bapanas (does not answer outside Indonesia), Global Fishing Watch (non-commercial licence),
Open-Meteo marine (free tier is non-commercial), KKP Market Intelligence (its data stopped on 9 June 2026).

## Labels

Every value carries a **kind** (internal record, official statistic, market observation, estimate, projection), the
**date the source gives** (`as_of`) and when it was **collected** (`fetched_at`). A value older than twice its source's
rhythm (daily: 4 days, monthly: 62 days) is shown as **Basi** (stale) and never used in a signal.

## Collection

`.github/workflows/intel.yml` runs on GitHub Actions at 18:10 Jakarta time, and again at 20:10 for anything that
failed (free for a public repository; it replaced a Netlify scheduled function, whose waiting cost server time on the
free plan). It calls `/api/cron/intel` (bearer `CRON_SECRET`) until nothing is left. Each call runs small tasks (one
outside request each) within about 9 seconds and reports what is left. A task that worked today is skipped; one that
failed is retried up to 3 times a day, failures last, so one broken source cannot block the others. The workflow also
fetches PIPP's volume feed, which takes ~17 seconds, and posts it to `/api/cron/intel?task=pipp:volume`. PIHPS and SP2KP
series are backfilled 120 days the first time; PIPP only offers today's figures, so its history builds up daily.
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

1. Run `supabase/upgrade-2026-12-intel.sql` once in the Supabase SQL Editor (see `docs/supabase-setup.md`).
2. Open Intelijen pasar → Sumber data and press **Ambil data sekarang** until nothing is left, or wait for the evening run.
3. Check the suggested product links under Sumber data and save them (or change them).

## Tests

`npm run test:rules` checks the parsers on real responses saved on 22 December 2026 (`scripts/fixtures/intel/`), the
link suggestions, every signal rule and the runner. The browser suite runs the whole collection from the same files
(`INTEL_FIXTURES_DIR`) and walks through the four screens.
