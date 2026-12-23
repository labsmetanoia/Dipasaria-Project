# Launching on dipasaria.com with Netlify (free, no credit card)

Netlify's Free plan hosts the whole platform (company website, shop, back-office, payment callbacks and the scheduled
jobs) at no cost and without a credit card, and it allows commercial use. GitHub stays where the code lives:
Netlify builds straight from the repository. HTTPS for dipasaria.com is free and automatic.

Together with Supabase Free (database, also no card), the running cost is **Rp 0** apart from the domain.

## What the free plan means in practice

| Topic | What to know |
|---|---|
| **Monthly allowance** | 300 credits a month. Netlify's rates: **15 credits per production deploy**; 20 per GB of traffic; 2 per 10,000 requests (pages, images, files); 10 per GB-hour of server time. Failed deploys, rollbacks and pull-request previews cost nothing. |
| **What that buys** | Measured, not estimated: the first billing period (29 Nov to 28 Dec 2026) used 314.7 credits with almost no customers: server time 133.1, production deploys 105 (7 deploys), traffic 66 (3.3 GB), requests 10.6 (52,827). Server time was high because every link on a page was pre-loaded in the background (about 30 extra server calls per visit to the shop page) and the unpaid-order job ran every 10 minutes. Both were cut on 22 Dec 2026 (`src/components/Link.tsx`, job every 20 minutes, market-data collection moved to GitHub Actions). Check **Usage** weekly until a full period confirms the new level. |
| **When it runs out** | Production deploys (and Netlify's Agent Runners) are **paused until the next billing cycle**. In December 2026 the published site stayed online on Netlify's "operational credits"; Netlify does not say how long those last, so treat an exhausted allowance as a risk to the site. Watch the usage; once you regularly pass about 200 credits, move up (see "Growing" below). |
| **Saving credits** | Deploys are the biggest cost. **Release in batches: at most one production deploy a week, fewer if server time and traffic already use more than about 200 credits.** The billing period runs from the 29th to the 28th. Work is built and tested on the work branch and its pull request (previews and GitHub tests are free), then merged to `main` once per release. `scripts/netlify-ignore.sh` skips the production build when a merge changes nothing the site is built from (docs, tests, GitHub workflows, SQL files); `[deploy]` in the commit message forces a build. |
| **Never on the free plan** | Netlify's **Agent Runners** (the "Make a new agent run" box in the Netlify app). They bill AI usage at 180 credits per US$1; Netlify's own docs warn that a single prompt can use most of a free plan's credits. |
| **Server location** | On the Free plan the shop's server code runs in the US (Ohio). Pages and photos are delivered from Netlify's worldwide network, so they stay quick in Jakarta, but each database call travels to the database and back. See step 1 for the database region. |

## 1. Database: Supabase (free, no card)

Every click, with checks: [`docs/supabase-setup.md`](supabase-setup.md). In short:

1. Sign up at **https://supabase.com** (with GitHub is easiest), then **New project**.
2. **Region:** choose **East US (Ohio)**, next to Netlify's free servers, so pages that read the database stay fast.
   - Already have a project in Singapore? It works as it is, with slower pages (every database call crosses the
     Pacific). You can move it later with `scripts/backup/restore.sh`.
3. Choose a strong database password and keep it in a password manager.
4. **SQL editor:** run `supabase/schema.sql`, then `supabase/seed.sql`. Never run `seed-demo.sql` here.
5. **Authentication → URL Configuration:** set **Site URL** to `https://dipasaria.com`.
6. **Authentication → Users → Add user:** your email and password. Then in the SQL editor:
   `insert into admins (user_id, label) values ('<the user id>', 'Pemilik');`
7. **Project Settings → API Keys** (and **Data API** for the URL): copy the **Project URL**, the **publishable key**
   (`sb_publishable_…`) and the **secret key** (`sb_secret_…`). The secret key is a secret. (Older projects show the
   legacy **anon** and **service_role** keys instead; they work the same way.)

## 2. Netlify account (no card)

1. Go to **https://app.netlify.com/signup** and choose **Sign up with GitHub**. Approve the access request.
2. Answer the short questions; choose the **Free** plan. No payment details are asked.

## 3. Import the project

1. **Add new project → Import an existing project → GitHub.** Allow Netlify access to the
   `labsmetanoia/dipasaria-project` repository (you can limit it to that one repository).
2. **Branch to deploy:**
   - before the pull request is merged: `claude/amazing-cori-ggmx09`;
   - after the merge: `main` (change it under **Project configuration → Build & deploy → Branches**).
3. Netlify reads the build settings from `netlify.toml`. Leave them as shown.
4. **Before clicking Deploy**, open **Add environment variables** (or do step 4 first, then **Deploys → Trigger
   deploy**).
5. Click **Deploy**. The first build takes about 3–5 minutes. Netlify gives the project an address like
   `something.netlify.app`. Write it down: it is needed for the `www` record in step 5. Rename it under
   **Project configuration → Change project name**, for example to `dipasaria`.

The production branch only builds when the latest commit message contains `[deploy]` (or the branch is `main`),
to save credits. If a deploy shows **Canceled** with "Skipped", ask Claude to push a deploy commit.

## 4. Settings (environment variables)

**Project configuration → Environment variables → Add a variable → Add a single variable.** Keep the scope on all
scopes. For each secret, tick **Contains secret values**.

| Key | Value |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://dipasaria.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | the Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the Supabase publishable key (`sb_publishable_…`), or the legacy anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | the Supabase secret key (`sb_secret_…`), or the legacy service_role key (secret) |
| `SESSION_SECRET` | 64 random letters and numbers (secret) |
| `CRON_SECRET` | another 64 random letters and numbers (secret) |

To make random values: a password manager's generator (64 characters, letters and numbers), or on a Mac
`openssl rand -hex 32`. Never put `DEMO_MODE` here.

Optional, when you are ready for each (explained in `.env.example`): `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`,
`ALERT_WEBHOOK_URL`, `MIDTRANS_SERVER_KEY`, `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`, `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`, `ANTHROPIC_API_KEY`, `GOOGLE_SITE_VERIFICATION`, `BPS_API_KEY` (secret; official
statistics on the market-intelligence desk, see `docs/market-intelligence.md`) and `COMTRADE_API_KEY`.

After adding or changing variables, start a new deploy: settings reach the site only with a new deploy. In the
classic view: **Deploys → Trigger deploy → Deploy project**. Netlify's newer **Manage** view has no such button
(the **⋯** menu on a deploy only offers download, deploy ID and log): merge any change into `main` (Claude can do
this for you), or create a build hook once under **Build and deploy → Hooks** and send it an empty POST request.

## 5. Connect dipasaria.com

1. **Domain management → Add a domain → Add a domain you already own:** `dipasaria.com`. Make `dipasaria.com` the
   **primary domain** (the shop's links use it); `www.dipasaria.com` then redirects to it.
2. Point the domain at Netlify, in one of two ways:

**Option A, records at your registrar** (simplest; nothing else changes):

| Type | Name | Value |
|---|---|---|
| A | `@` | `75.2.60.5` |
| CNAME | `www` | your `something.netlify.app` address |

Remove any other A, AAAA, parking or forwarding records for `@` and `www`. Keep MX records if you use email on the
domain.

**Option B, Netlify DNS** (Netlify then serves the main domain from its worldwide network too): in Netlify choose
**Set up Netlify DNS**, then at the registrar replace the nameservers with the four Netlify shows. Re-create any email
(MX) records in Netlify first.

3. Wait until Netlify shows the domain as verified (minutes, sometimes a few hours). Netlify then issues the HTTPS
   certificate by itself (**Domain management → HTTPS**). Leave **Force HTTPS** on.
4. Check everything from your computer:

```bash
bash scripts/check-domain.sh 75.2.60.5
```

With Netlify DNS (option B), use `any` instead of `75.2.60.5`.

## 6. Connect the services and check

The same as `docs/deploy.md` steps 7 and 8:
- **Midtrans:** set the notification URL to `https://dipasaria.com/api/payments/midtrans`.
- **Turnstile:** add `dipasaria.com` to the widget's hostnames, if you use it.
- **Google Search Console:** verify the domain, then submit `https://dipasaria.com/sitemap.xml`.
- **Back-office → Sistem:** every line green or explained.
- Place a real small order, pay it, and check the WhatsApp message.
- **GitHub backups:** set the secret `APP_URL` to `https://dipasaria.com` (README, "Daily backups").

The scheduled jobs run by themselves (Netlify times are UTC):

| Job | When (Jakarta) |
|---|---|
| Standing orders and weekly boxes | 19:45 daily |
| Morning brief | 02:00 daily |
| Unpaid orders, QR checks, WhatsApp queue | every 10 minutes |

See them under **Logs → Functions** (`cron-standing-orders`, `cron-morning-brief`, `cron-expire-unpaid`). Each run
logs one line.

## Day to day

| Task | How |
|---|---|
| Publish a change | Merge to `main`: Netlify builds and publishes it (15 credits) |
| Roll back | **Deploys** → an earlier deploy → **Publish deploy** (free; classic view), or revert the change on `main` |
| Change a setting | Environment variables, then a new deploy (see step 4) |
| See errors | **Logs → Functions**, and **Back-office → Sistem** |
| Watch the allowance | **Team → Usage** (or **Billing**): credits used this month |

## Growing

When the credits regularly run short, or for the fastest pages in Jakarta:
- **Netlify Personal or Pro** (paid): more credits, and the server code can then run in Singapore. It needs a payment
  card or another payment method Netlify accepts.
- **Your own server** (`docs/deploy.md`): the same code, already prepared (Docker, HTTPS, scheduled jobs, deploys from
  GitHub). Set the GitHub variable `DEPLOY_TARGET` to `server`, and move the database to Singapore with
  `scripts/backup/restore.sh`.
