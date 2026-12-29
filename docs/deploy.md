# Launching on dipasaria.com: your own server, deployed by GitHub

> **No server and no credit card yet?** Start with the free Netlify setup in [`docs/netlify.md`](netlify.md). This
> guide is for later, when you move to your own server.

GitHub stays the single place where Dipasaria is developed and deployed. Every push to `main` that passes CI is
built into a container image, stored in GitHub's own container registry (ghcr.io) and started on your server.
GitHub also runs the uptime check and the nightly backup.

The server is a small rented Linux machine. It runs three containers and no hosting platform:

| Container | Job |
|---|---|
| `caddy` | HTTPS for dipasaria.com, with free certificates renewed automatically |
| `app` | The shop, storefront and back-office (Next.js) |
| `cron` | The scheduled jobs on Jakarta time: standing orders at 19.45, morning brief at 02.00, unpaid-order expiry every 10 minutes |

Supabase stays where it is (database, file storage, admin login).

```
 you ── push / merge to main ──► GitHub: CI ─► Deploy (build image ─► ghcr.io ─► ssh to server) ─► health check
                                    │ Uptime (hourly)   Backup (nightly)
 visitors ─► dipasaria.com (DNS A record) ─► server: caddy (https) ─► app ─► Supabase
                                               cron ─► app (scheduled jobs)
```

Why not GitHub Pages: it serves static files only. Checkout, logins, the back-office, Midtrans payment callbacks and
the scheduled jobs all need a running server.

Plan about two hours, plus up to a few hours for the domain to start pointing at the server. Do the steps in order.

---

## 1. Rent the server

- **Provider:** any VPS provider that offers Ubuntu (for example DigitalOcean, Vultr, Linode/Akamai, or an Indonesian one such as Biznet Gio or IDCloudHost).
- **Region:** **Singapore**, or the region of your Supabase project. Every page talks to the database, so the closer the better.
- **Size:** 2 vCPU, 2 GB RAM, 40 GB disk, Ubuntu 24.04 LTS. The app is built on GitHub, not on the server, so this is enough to start. Move to 4 GB if the back-office feels slow at peak.
- **Cost:** about US$6–12 a month, depending on the provider.

**No-cost option: Oracle Cloud Always Free.** An Always Free account includes Arm (Ampere A1) machines worth 4 cores
and 24 GB of memory in total, and 10 TB of outbound traffic a month, at no charge. Sign-up asks for a card to verify
identity. **Registering, two-step sign-in, a spending alert and creating the server step by step:
[`docs/oracle-signup.md`](oracle-signup.md).** In short:
- Choose **Singapore** as the home region at sign-up: free machines only run in the home region, and the database is in
  Singapore too.
- Create one instance: shape **VM.Standard.A1.Flex** (2 cores, 12 GB is plenty) with **Ubuntu 24.04**, with your own
  admin SSH key. On Oracle you sign in as `ubuntu` and run step 2 after `sudo -i`. If Oracle answers "out of capacity",
  try again later or another availability domain.
- In GitHub, add the repository variable `SERVER_ARCH` = `arm64` (step 5), so the image is built for Arm.
- Open ports 80 and 443 twice:
  - in Oracle (**Networking → Virtual cloud networks → your network → Security lists → Add ingress rules**, source
    `0.0.0.0/0`, TCP 80 and 443);
  - on the machine, whose Ubuntu image blocks incoming ports by default. Instead of `ufw` in step 2, run:

    ```bash
    sudo iptables -I INPUT 5 -p tcp -m multiport --dports 80,443 -j ACCEPT && sudo iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT && sudo netfilter-persistent save
    ```
- Oracle may reclaim an Always Free machine that stays nearly idle for 7 days. Nothing is stored on the machine (orders
  live in Supabase, certificates are fetched again), so recovery is a new instance and **Run workflow**. Upgrading the
  account to Pay As You Go keeps the free resources free; set a budget alert of US$1 if you do.

Write down the server's **IPv4 address**, and its IPv6 address if it has one. Take the server's root login (password or SSH key) from the provider's dashboard.

## 2. Prepare the server (once)

**On your computer**, make a key that only GitHub will use to deploy. Keep the private key safe and do not reuse it:

```bash
ssh-keygen -t ed25519 -C "github-deploy-dipasaria" -f dipasaria_deploy -N ""
```

**On the server**, logged in as root (`ssh root@SERVER_IP`), run each step:

```bash
apt-get update && apt-get -y upgrade && apt-get -y install unattended-upgrades ufw
```

```bash
curl -fsSL https://get.docker.com | sh
```

```bash
adduser --disabled-password --gecos "" deploy && usermod -aG docker deploy && install -d -o deploy -g deploy /opt/dipasaria
```

```bash
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
```

Paste the **public** key (the contents of `dipasaria_deploy.pub`) into `/home/deploy/.ssh/authorized_keys`, then lock its permissions:

```bash
nano /home/deploy/.ssh/authorized_keys
```

```bash
chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys
```

Open only SSH, HTTP and HTTPS:

```bash
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
```

Security updates now install themselves (`unattended-upgrades`). Members of the `docker` group can control the whole machine, so the deploy key is as powerful as root: keep it only in GitHub.

**Back on your computer**, record the server's identity so GitHub can refuse a server it does not recognise:

```bash
ssh-keyscan -t ed25519 SERVER_IP
```

Keep that one line for step 5 (`SSH_KNOWN_HOSTS`). Check that `ssh -i dipasaria_deploy deploy@SERVER_IP` logs you in.

## 3. Point dipasaria.com at the server

At the registrar where you bought the domain (its DNS or "Kelola DNS" page):

| Type | Name / Host | Value | TTL |
|---|---|---|---|
| A | `@` | your server's IPv4 address | 300 |
| A | `www` | the same IPv4 address | 300 |
| AAAA | `@` and `www` | the server's IPv6 address (**only** if it has one) | 300 |
| CAA (optional) | `@` | `0 issue "letsencrypt.org"` | 3600 |

- Remove any "parking", "forwarding" or default A/CNAME records the registrar created for `@` and `www`. Keep MX records if you use email on the domain.
- If the domain's DNS is on Cloudflare, set these records to **DNS only** (grey cloud). Caddy makes the certificate itself, and the shop reads the visitor's address from Caddy.
- Check from your computer until both answer with your server's address (minutes, sometimes a few hours):

```bash
dig +short dipasaria.com
```

```bash
dig +short www.dipasaria.com
```

## 4. Prepare the production database (Supabase)

1. Use (or create) a Supabase project in Singapore.
2. In the SQL editor:
   - **A new project:** run `supabase/schema.sql`, then `supabase/seed.sql`.
   - **An existing project:** run each file in `supabase/migrations/` that it has not run yet, in order. That includes `022_function_lockdown.sql` (security fix), `023_gift_batches.sql`, `024_launch_readiness.sql`, `025_tier1_services.sql`, `026_indonesian_copy.sql`, `027_market_intel.sql`, `028_market_intel_phase2.sql`, `029_market_intel_phase3.sql` and `030_market_intel_phase4.sql`. Then re-run `schema.sql` and `seed.sql`.
   - Never run `seed-demo.sql` on the live project.
3. **Authentication → URL Configuration:** set **Site URL** to `https://dipasaria.com`.
4. **Authentication → Users:** add your owner login (email and password). In the SQL editor, insert its id into the `admins` table, as in the README.
5. **Project Settings → API:** copy the project URL, the `anon` key and the `service_role` key for step 5. The `service_role` key is a secret.

## 5. Settings in GitHub

You can do this and the first deploy **before merging** anything into `main` (step 6 explains how). These settings stay the same after the merge.

**Settings → Secrets and variables → Actions → Variables** (repository variables, not secret):

| Name | Value |
|---|---|
| `DEPLOY_TARGET` | `server` (turns on deploys to your own server) |
| `SITE_URL` | `https://dipasaria.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | the Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the Supabase `anon` key (public by design) |
| `SERVER_ARCH` | only for an Arm server such as Oracle's free machines: `arm64` |

**Settings → Environments → New environment → `production`**, then add these **environment secrets**:

| Name | Value |
|---|---|
| `SSH_HOST` | the server's IPv4 address |
| `SSH_USER` | `deploy` |
| `SSH_PRIVATE_KEY` | the whole contents of `dipasaria_deploy` (the private key, including the BEGIN/END lines) |
| `SSH_KNOWN_HOSTS` | the line from `ssh-keyscan` in step 2 |
| `PRODUCTION_ENV` | the shop's settings, as below (several lines) |

`PRODUCTION_ENV` becomes the server's `.env` on every deploy. Generate the two random secrets with `openssl rand -hex 32`. Leave out the optional lines you do not use yet, and never put `DEMO_MODE` here.

```
NEXT_PUBLIC_SITE_URL=https://dipasaria.com
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
SESSION_SECRET=...64 random characters...
CRON_SECRET=...another 64 random characters...
SITE_DOMAIN=dipasaria.com
# optional, each explained in .env.example:
# TURNSTILE_SITE_KEY=  TURNSTILE_SECRET_KEY=
# ALERT_WEBHOOK_URL=
# MIDTRANS_SERVER_KEY=
# WHATSAPP_TOKEN=  WHATSAPP_PHONE_NUMBER_ID=
# VAPID_PUBLIC_KEY=  VAPID_PRIVATE_KEY=  VAPID_SUBJECT=mailto:halo@dipasaria.com
# ANTHROPIC_API_KEY=
# GOOGLE_SITE_VERIFICATION=
```

Optional: under the `production` environment, add yourself as a **required reviewer**. Each deploy then waits for your click.

**Backups:** in the secrets of the "Daily database backup" workflow (README, section Daily backups), set `APP_URL` to `https://dipasaria.com`, and use the same `CRON_SECRET` as above.

## 6. First deploy

**Before the merge (launching from the working branch).** GitHub only shows **Run workflow** for workflows that are
already on `main`, but pushing a tag whose name starts with `deploy-` runs the deploy for the tagged commit from any
branch. On your computer, in a copy of the repository:

```bash
git fetch origin claude/amazing-cori-ggmx09
```

```bash
git tag deploy-1 FETCH_HEAD && git push origin deploy-1
```

Use `deploy-2`, `deploy-3` and so on for later deploys from the branch. (Or ask Claude to push the tag.) If the
`production` environment has **Deployment branches and tags** set to protected branches only, add the rule `deploy-*`
for tags, or deploys from a tag are refused.

**After the merge:** every push to `main` that passes CI deploys itself, and **Actions → Deploy → Run workflow** is
available for deploying by hand. The Uptime check also starts running then: GitHub runs scheduled workflows only from
`main`.

Either way, the run:

1. checks that every setting above is present;
2. builds the image (about 5 minutes the first time, faster later thanks to the build cache);
3. pushes it to `ghcr.io/labsmetanoia/dipasaria-project`;
4. copies `deploy/` to `/opt/dipasaria` on the server and writes `.env`;
5. starts the containers.

Caddy then requests the certificate for dipasaria.com. This only works once step 3's DNS records point at the server. The run ends by opening `https://dipasaria.com/api/health`. If it fails only because DNS was not ready yet, run it again later.

**Check the domain** from your computer once the run is green. It checks DNS, the certificate, the redirects and the
shop, and each line says ok or what to fix:

```bash
bash scripts/check-domain.sh SERVER_IP
```

## 7. Connect the services to the domain

- **Midtrans** (Settings → Configuration): set the Payment Notification URL to `https://dipasaria.com/api/payments/midtrans`.
- **Cloudflare Turnstile** (if used): add `dipasaria.com` to the widget's hostnames.
- **WhatsApp Business:** set the business profile's website to `https://dipasaria.com`. Message links use `NEXT_PUBLIC_SITE_URL`; the examples in `docs/whatsapp-templates.md` already use the new address.
- **Google Search Console:**
  - add a **Domain** property for `dipasaria.com` and verify it with the TXT record it gives you at the registrar (or use `GOOGLE_SITE_VERIFICATION`);
  - then submit `https://dipasaria.com/sitemap.xml`.
- **Google Business Profile and Instagram:** link to `https://dipasaria.com`.
- **Web push:** keep `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` unchanged from now on.

## 8. Go-live checks

1. `https://dipasaria.com` opens with a padlock; `http://dipasaria.com` and `https://www.dipasaria.com` both land on `https://dipasaria.com`.
2. **Back-office → Sistem:** every line green or explained; the database line says Supabase, not demo.
3. Place a real household order for a small amount, pay it (QRIS, or transfer marked paid), and check the WhatsApp message.
4. Sign in to the back-office with your owner login; open a restaurant account and place an order.
5. **The next evening:** after 19.45, check that standing orders ran (**Sistem**, or the cron log below).
6. **The next morning:** the 02.00 brief arrived (if `ALERT_WEBHOOK_URL` is set), the nightly backup is green under **Actions**, and **Sistem** shows its result.
7. After the merge into `main`: the **Uptime** workflow runs hourly and is green.

## Day to day

| Task | How |
|---|---|
| Deploy a change | Merge to `main`. CI runs, then Deploy (about 5–8 minutes in total) |
| Roll back | **Actions → Deploy → Run workflow** with the last good commit's SHA (from the commit list) in **ref** |
| Change a setting or secret | Edit `PRODUCTION_ENV` in the `production` environment, then run **Deploy** again. Settings reach the server only on a deploy |
| See what the shop is doing | `ssh deploy@SERVER_IP`, then `cd /opt/dipasaria && docker compose logs -f app` |
| Check the scheduled jobs | `docker compose logs cron` |
| Restart the shop | `docker compose restart app` |
| Server status | `docker compose ps`. The app container reports "healthy" when it answers |

**Upkeep**
- Security updates install themselves. Reboot the server about once a month, or when `/var/run/reboot-required` exists, with `sudo reboot`. The containers come back on their own.
- Old images are cleaned up after each deploy.
- Raise the pinned Caddy and Alpine versions in `deploy/docker-compose.yml` once or twice a year.
- `patches/next+15.5.28.patch` fixes a Next.js 15 fault that only shows on your own server: if a visitor left a page
  in the first milliseconds of loading a photo, that photo size stopped loading for everyone until a restart. The
  patch is applied automatically on every install. Next.js 16 contains the same fix, so when upgrading Next.js,
  delete the patch if the new version has it (the install stops with an error if the patch no longer fits). CI's
  `scripts/test-image-abort.sh` checks for the fault either way.

**Costs to expect**
- the server (US$6–12/month);
- the domain;
- Supabase (Free to start, Pro at US$25/month for daily backups and more room);
- GitHub Actions minutes:
  - unlimited on a public repository;
  - 2,000 minutes a month free on a private repository (GitHub Free). A full CI run takes about 20–25 minutes, a deploy 5–8 and an hourly uptime check about 1, so watch **Settings → Billing** if you push many times a day.

**If GitHub Actions is down,** the shop keeps running: only new deploys wait.
