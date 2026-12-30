# Supabase: setting up the production database

About 20 minutes, free, no card. At the end you have the database the shop runs on, your owner login for the
back-office, and the three values Netlify needs (`docs/netlify.md` step 4).

## 1. Create a new project (do not reuse an old paused one)

The region of a project is fixed when it is created. For hosting on Netlify Free the database belongs in
**East US (Ohio)**, next to Netlify's free servers, so create a new project. An older paused project can stay paused:
paused projects do not count toward the Free plan's two active projects. Delete it later if you no longer need it.

1. On the **Projects** page, click **New project**.
2. **Organization:** your team (Free).
3. **Project name:** `dipasaria`.
4. **Database password:** click **Generate a password**, then copy it into your password manager. It is needed later
   for backups (the README's "Daily backups") and cannot be shown again (it can be reset).
5. **Region:** **East US (Ohio)**.
6. **Security options:** keep the defaults: the **Data API** on, using the **public** schema. The shop talks to the
   database through the Data API.
7. Click **Create new project** and wait 1–2 minutes until the project's home page loads.

## 2. Create the tables and the catalogue

The two files are in the GitHub repository, on the branch `claude/amazing-cori-ggmx09` until it is merged (then on
`main`):
- `supabase/schema.sql` (tables, rules, functions, storage buckets);
- `supabase/seed.sql` (categories, products, delivery areas, time slots, settings).

For each file, in order:
1. On GitHub, open the file (switch the branch selector to `claude/amazing-cori-ggmx09`), then click the
   **Copy raw file** button (two overlapping squares, top right of the file view).
2. In Supabase: **SQL Editor** (left menu) → **+ New query** (or **New SQL snippet**).
3. Paste, then click **Run** (or Ctrl+Enter). If Supabase warns about destructive operations, confirm: the files only
   create or update what the shop needs.
4. Wait for **Success. No rows returned**.

Run `schema.sql` first, then `seed.sql`. **Never** run `seed-demo.sql` or anything from `scripts/` here: they add test
accounts with published passwords.

**Check:** in a new query, run

```sql
select (select count(*) from products) as products, (select count(*) from categories) as categories,
       (select count(*) from delivery_areas) as areas;
```

Expected: 57 products, 8 categories, 5 areas. Under **Storage** you should see two buckets: `lot-photos` and
`documents`.

## 3. Sign-in settings

1. **Authentication → Sign In / Providers:** turn **off** **Allow new users to sign up**, then **Save**. Only you add
   back-office users. (Customers and restaurants sign in with codes inside the shop, not with Supabase accounts.)
2. **Authentication → URL Configuration:** set **Site URL** to `https://dipasaria.com` and **Save**.

## 4. Your owner login for the back-office

1. **Authentication → Users → Add user → Create new user.**
2. Your email address and a strong password (keep it in your password manager). Tick **Auto Confirm User**.
   Click **Create user**.
3. Click the new user and copy its **User UID** (a long code like `3f2a…-…`).
4. **SQL Editor → New query**, replace the code below with yours, and run it:

```sql
insert into admins (user_id, label) values ('PASTE-THE-USER-UID-HERE', 'Pemilik');
```

This login opens `https://dipasaria.com/admin`. Team members get their own logins later from **Back-office → Tim**.

### Two-step login

Every owner login has two steps: the password, then a 6-digit code from an authenticator app on your phone
(Google Authenticator, Microsoft Authenticator, Authy or 1Password all work). The first time you sign in after the
password, the login page asks you to set the app up: scan the QR code, type the code it shows, and you are in. From
then on the page asks for the code after every password.

- **Keep a backup.** While setting up, open **"Tidak bisa memindai? Ketik kunci ini"** and save the key in a second
  app as well (a second phone, or your password manager). Both then show the same codes.
- **Supabase setting:** Authentication → Multi-Factor must have **TOTP (App Authenticator)** enabled. It is on by
  default on every project; only check it if the QR code does not appear.
- **The database enforces it too.** `is_admin()` (row-level security) only accepts a session that passed both steps,
  so the password alone cannot be used against the Supabase API either. Upgrading an existing project: run
  `supabase/migrations/027_admin_two_step.sql` once (re-running `schema.sql` does the same).
- **Phone lost or reset, and no backup:** sign in to supabase.com (protect that account with its own two-step login),
  open **SQL Editor** and run, with your email:

  ```sql
  delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'pemilik@dipasaria.com');
  ```

  Your next back-office login asks you to set up an authenticator app again.
- Team members (packer, driver, finance) are not affected: they sign in with a code sent to their own WhatsApp.

## 5. The values for Netlify

Write these three down for `docs/netlify.md` step 4:

| Where in Supabase | Value | Netlify variable |
|---|---|---|
| **Project Settings → Data API** (or the **Connect** button at the top): **Project URL** | `https://xxxx.supabase.co` | `NEXT_PUBLIC_SUPABASE_URL` |
| **Project Settings → API Keys → Publishable key** | `sb_publishable_…` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| **Project Settings → API Keys → Secret keys** (click to reveal, then copy) | `sb_secret_…` | `SUPABASE_SERVICE_ROLE_KEY` |

The secret key gives full access to the database. Put it only in Netlify (marked as secret) and your password
manager, never in a message, a screenshot or the code. If it ever leaks, create a new secret key on the same page
and delete the old one.

(Projects created before the new key format show **anon** and **service_role** keys instead; they go in the same
two variables.)

## Good to know

- **Free-plan pausing:** Supabase pauses a free project after about a week with little database activity, and emails
  you first. Once the shop is live, its scheduled jobs touch the database every 10 minutes, so this does not happen.
  Until the site is live, if it does pause, open the project and click **Restore**.
- **Backups:** the Free plan has no automatic backups. The repository's nightly backup workflow covers this (README,
  "Daily backups"); it needs the database password from step 1.4.
- **Limits:** 500 MB database and 1 GB file storage on the Free plan, plenty to start. The usage panel on the
  Projects page shows where you stand.
- **Easiest update for the December 2026 release:** paste the whole of `supabase/upgrade-2026-12.sql` into a new
  query in the SQL Editor and click **Run** once. It backs up the catalogue and settings tables first (schema
  `backup_20261206`), runs everything below in one transaction (all or nothing), adds only the new catalogue rows,
  and ends with a check row. `supabase/rollback-2026-12.sql` puts the catalogue text back from that backup.
- **Updating a project created before December 2026:** in the SQL Editor, run
  `supabase/migrations/024_launch_readiness.sql`, then `supabase/migrations/025_tier1_services.sql`, then run
  `supabase/schema.sql` and `supabase/seed.sql` again, then `supabase/migrations/026_indonesian_copy.sql` (the
  rewritten Indonesian catalogue text; it leaves anything you have edited in the back-office alone). Do this before or right after the update goes live: the new
  version reads the new columns and tables (seller NIB and address, weekdays without deliveries, weighing photos,
  weekly restaurant prices, spec cards, sourcing requests, drop points). All five files are safe to run more than once.
- **Market intelligence (late December 2026):** paste `supabase/upgrade-2026-12-intel.sql` into a new query and click
  **Run** once. It only adds five tables (`intel_*`) and one settings column, with their access rules, in one
  transaction, and ends with a check row (5, 5, 1, 5). It is the same as `supabase/migrations/027_market_intel.sql`
  plus the access rules that `schema.sql` would add. Safe to run more than once. See `docs/market-intelligence.md`.
  Then, for phase 2 (supplier directory, sea-temperature layer, vessel arrivals), paste
  `supabase/upgrade-2026-12-intel-2.sql` the same way; its check row reads 2, 2, 2, true.
  For phase 3 (reference prices, trade by HS code), paste `supabase/upgrade-2026-12-intel-3.sql`; its check row reads
  2, 2, 2, 3 on a first run.
  For phase 4 (price alerts), paste `supabase/upgrade-2026-12-intel-4.sql`; its check row reads 2, 2, 2, true.
- **Pilot scope:** `supabase/pilot-scope.sql` narrows the shop to an invite-only pilot. It keeps one area, one kitchen
  window and one household window, closes Sundays and keeps about 25 products. Read it and adjust the product list
  first. It switches things off without deleting anything, and its last lines undo it. See
  `docs/launch-readiness.md`.
