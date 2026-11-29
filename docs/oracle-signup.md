# Oracle Cloud: registering and preparing the free server

This takes about 45 minutes. At the end you have an Oracle Cloud account, protected with two-step sign-in, a spending
alert, and a free Arm server in Singapore with a public IP address, ready for `docs/deploy.md` step 2.

## Before you start

Have these ready:

| What | Notes |
|---|---|
| An email address | One Oracle Cloud account per email. Use one you will keep, for example a business address. |
| A mobile phone | For a verification code by SMS, and for the authenticator app later. |
| A credit card | **Visa, Mastercard or Amex credit card in your own name**, with online and international transactions switched on (Oracle charges from abroad, in US dollars). Oracle does **not** accept debit cards that need a PIN, or virtual, single-use or prepaid cards. Your bank may send a 3-D Secure code by SMS. |
| Your address | Exactly as your bank has it for the card. A mismatch is the most common reason a sign-up is refused. |

**Tips that avoid a refused sign-up:** use your real name and the card holder's details, switch off any VPN, and sign up
from the country you live in. If Oracle says it cannot complete the sign-up, do not retry many times in a row: wait a
day, or ask Oracle's live chat (on the sign-up page) for help.

**What the card is for:** identity checks only. You may see a small temporary hold, which the bank removes by itself
within about 3–5 days. Oracle does not charge the card unless you later upgrade the account yourself.

## 1. Create the account

1. Open **https://signup.oraclecloud.com**.
2. **Country:** Indonesia. Enter your name and email, complete the "I am not a robot" check, and click
   **Verify my email**.
3. Open the email from Oracle (check spam) and click its link within 30 minutes. It brings you back to the sign-up page.
4. **Password:** at least 8 characters with upper and lower case, a number and a symbol. Store it in a password manager.
5. **Customer type:**
   - **Company** if Dipasaria is a registered business (PT or CV): enter the legal company name. Invoices are then in
     the company's name if you ever pay for anything.
   - **Individual** otherwise.
6. **Cloud account name:** for example `dipasaria`. Lowercase letters and numbers, no spaces. You type it every time
   you sign in, and it cannot be changed. Write it down.
7. **Home region: Singapore (ap-singapore-1).** This is the most important choice, and it is permanent: free servers can
   only be created in the home region, and the shop's database (Supabase) is in Singapore.
8. Click **Continue**, then enter your address and mobile number (with country code +62, without the first 0, for
   example `+62 812…`). Enter the code Oracle sends by SMS.
9. **Payment verification:** click **Add payment verification method**, choose **Credit card**, and enter the card
   details. Complete the bank's code check if asked. You should see "Thank you, your payment verification is
   complete".
10. Tick the agreement and click **Start my free trial**.

Oracle now prepares the account. This usually takes a few minutes, sometimes longer. Wait for the email **"Your Oracle
Cloud account is fully provisioned"** before continuing.

## 2. First sign-in and two-step verification

1. Go to **https://cloud.oracle.com**, enter the **cloud account name** from step 1.6, and click **Next**.
2. Leave the identity domain on **Default** if asked. Sign in with your email and password.
3. Oracle requires two-step verification on the first sign-in (this cannot be skipped):
   1. Install **Oracle Mobile Authenticator** (or Google Authenticator / Microsoft Authenticator) on your phone.
   2. Click **Enable secure verification**, choose **Mobile app**, and scan the QR code with the app.
   3. Enter the 6-digit code the app shows.
4. Add a **backup method** right away, in case the phone is lost: your profile (top right) → **My profile** →
   **2-step verification**. Add a second method or generate **bypass codes**, and store them in your password manager.

## 3. What you have now: the trial and Always Free

- For the first **30 days** you also have **US$300 of trial credit**. Anything created with that credit that is not
  "Always Free" is removed when the trial ends.
- **Always Free** resources stay free with no time limit, during and after the trial. When you create something, look
  for the **Always Free-eligible** label, and stay with those. Everything in this guide is Always Free.
- **Stay on the free account for now.** Upgrading to Pay As You Go is optional and can wait; see section 6.

## 4. A spending alert (a safety net)

Nothing in this guide costs money, but an alert tells you immediately if something ever does.

1. Menu (☰) → **Billing & Cost Management** → **Budgets** → **Create budget**.
2. Name `safety-net`, target: your whole account (the root compartment), **monthly amount US$1**.
3. Alert rule: **Actual spend**, threshold **1%** of the budget, your email address.
4. Click **Create**.

## 5. Create the free server

### 5.1 An admin key on your computer

This key is for you to sign in to the server. The GitHub deploy key from `docs/deploy.md` step 2 is a separate key,
added later.

On Mac or Linux (Terminal), or Windows (PowerShell):

```bash
ssh-keygen -t ed25519 -C "dipasaria-admin" -f oracle_admin
```

This creates `oracle_admin` (private: keep it safe, never share it) and `oracle_admin.pub` (public: given to Oracle).

### 5.2 The instance

1. Menu (☰) → **Compute** → **Instances** → **Create instance**.
2. **Name:** `dipasaria-server`.
3. **Image and shape** → **Edit**:
   - **Change image:** **Canonical Ubuntu** → version **24.04** → **Select image**.
   - **Change shape:** **Virtual machine** → **Ampere** → **VM.Standard.A1.Flex**. Set **2 OCPUs** and **12 GB**
     memory (within the free 4 OCPUs and 24 GB). It shows **Always Free-eligible**. **Select shape**.
4. **Networking:** keep **Create new virtual cloud network** and **Create new public subnet**, and make sure
   **Automatically assign public IPv4 address** is on.
5. **Add SSH keys:** **Upload public key files (.pub)** → choose `oracle_admin.pub`.
6. **Boot volume:** leave the default (about 47 GB; up to 200 GB in total is free).
7. Click **Create**. After a minute or two the status turns **Running**.

If Oracle answers **"Out of capacity for shape VM.Standard.A1.Flex"**: free Arm machines in Singapore are sometimes
fully booked. Try another **availability domain** (in the Placement section) if one is offered, or try again a few
hours later. Early morning Jakarta time often works. As a stopgap, the shape **VM.Standard.E2.1.Micro** (AMD, also
Always Free) can run the shop with little traffic. In that case do not set `SERVER_ARCH` in GitHub.

8. On the instance page, copy the **Public IP address**. This is `SERVER_IP` in all the other steps.

### 5.3 Open the web ports in Oracle's network

1. On the instance page, click the **subnet** link (under Primary VNIC), then the **Default Security List**.
2. **Add ingress rules**, three times, each with source CIDR `0.0.0.0/0`:
   - IP protocol **TCP**, destination port **80**;
   - IP protocol **TCP**, destination port **443**;
   - IP protocol **UDP**, destination port **443** (faster HTTPS for newer browsers).
3. Port 22 (SSH) is already open.

### 5.4 Sign in to the server for the first time

```bash
ssh -i oracle_admin ubuntu@SERVER_IP
```

Answer `yes` to the fingerprint question. On Oracle the user is **`ubuntu`**, not `root`. Become root for the setup:

```bash
sudo -i
```

Now continue with **`docs/deploy.md` step 2**, with two differences for Oracle:
- skip the `ufw` line;
- open the web ports on the machine itself instead, because Oracle's Ubuntu image blocks them by default:

```bash
iptables -I INPUT 5 -p tcp -m multiport --dports 80,443 -j ACCEPT && iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT && netfilter-persistent save
```

In GitHub, set the repository variable **`SERVER_ARCH`** to **`arm64`** (`docs/deploy.md` step 5).

## 6. Keeping the free server

- **Idle reclamation:** Oracle may reclaim an Always Free machine that stays nearly idle for 7 days (95th-percentile CPU
  under 20%). It sends an email first. Nothing important lives on the machine (orders are in Supabase, certificates are
  fetched again), so recovery is: create a new instance (section 5.2), update the DNS A records and the GitHub secrets
  `SSH_HOST` and `SSH_KNOWN_HOSTS`, then run **Deploy**.
- **Optional upgrade to Pay As You Go** (Menu → **Billing & Cost Management** → **Upgrade and manage payment**): Always
  Free resources stay free and you are charged only above the free limits. Users report it also stops idle
  reclamation, but Oracle does not state this officially. Keep the US$1 budget alert from section 4 if you upgrade.
- **The public IP** stays the same through restarts. It changes only if the instance is deleted and created again.
- **Help:** Free accounts get help through the live chat on Oracle's sign-in and sign-up pages, not through Oracle
  Support.
