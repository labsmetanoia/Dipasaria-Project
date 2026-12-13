-- Dipasaria upgrade, December 2026: launch readiness (024), Tier 1 services (025), the current schema and functions,
-- the new catalogue rows (portion-cut fillet options, Imlek 2027 pre-order) and the rewritten Indonesian catalogue
-- text (026). One file, one run: Supabase → SQL Editor → New query → paste everything → Run.
--
-- Safe by design:
--   * Step 0 copies every catalogue and settings table into the schema backup_20261206 before anything changes.
--     supabase/rollback-2026-12.sql restores the text from there if you ever need to.
--   * Everything runs in ONE transaction: if any statement fails, nothing at all is changed.
--   * No customer data (orders, accounts, payments) is modified. Catalogue text you edited in the back-office is
--     kept (026 only replaces text that is still the original starter text). Products, options and promos you
--     deleted are NOT re-created (only the rows that are new in this release are inserted).
--   * Safe to run more than once.
-- The last statement prints a check; every column should show the value in its name.

begin;

-- 0. Backup of the tables this upgrade can touch (kept until you drop the schema backup_20261206)
create schema if not exists backup_20261206;
do $$
declare t text;
begin
  foreach t in array array['settings', 'categories', 'campaigns', 'products', 'variants', 'prep_options', 'delivery_areas', 'delivery_slots', 'promos'] loop
    if not exists (select 1 from information_schema.tables where table_schema = 'backup_20261206' and table_name = t) then
      execute format('create table backup_20261206.%I as table public.%I', t, t);
    end if;
  end loop;
end $$;
revoke all on schema backup_20261206 from public;

-- 1. Migration 024: launch readiness
-- Launch-readiness fixes (December 2026, from the assessment of 5 December 2026). Run once in the Supabase SQL editor
-- on an existing project, then re-run supabase/schema.sql (it adds the closed-weekday check to place_order and grants
-- the server role access to the new columns). Safe to run more than once.

-- Seller identity (footer, terms of sale) and weekdays without deliveries (1 = Monday … 7 = Sunday).
alter table settings add column if not exists nib text;
alter table settings add column if not exists legal_address text;
alter table settings add column if not exists closed_weekdays smallint[] not null default '{}';

-- Photo of each order line on the scale, shown to the customer next to the weight with the final invoice.
alter table order_items add column if not exists photo_url text;
alter table order_items add column if not exists photo_path text;

-- Whole fish by the kilo: the smallest order is one fish at the lower bound of its size grade (a 1–2 kg fish cannot be
-- delivered whole as 0.5 kg). Only the starter sizes still at the old 0.5 kg minimum are changed; sizes the owner has
-- edited since are left alone (the back-office now refuses a minimum below one fish when a size is saved).
update variants set min_qty = 1 where id in ('v_kakap_l', 'v_kerapu', 'v_kputih_l', 'v_kputih_s', 'v_kuwe') and min_qty = 0.5 and step_qty = 0.5;
update variants set min_qty = 3 where id = 'v_tutuh' and min_qty = 0.5 and step_qty = 0.5;

-- 2. Migration 025: Tier 1 services
-- Tier 1 services (December 2026, from the strategy assessment of 6 December 2026): weekly price bands for restaurants,
-- spec cards per restaurant, the chef's sourcing desk and shared drop points for households. Run once in the Supabase
-- SQL editor on an existing project, then re-run supabase/schema.sql (it adds the drop-point address to place_order,
-- the row-level security on the new tables and the server role's access to them), then supabase/seed.sql (it adds the
-- portion-cut preparation options and the Imlek and Lebaran 2027 pre-orders, both switched off). Safe to run more
-- than once.

-- Weekly price bands: the restaurant price is fixed until this date (inclusive).
alter table variants add column if not exists business_price_until date;
-- Margin buffer (percentage points) on top of the wholesale target when suggesting a price fixed for a week.
alter table settings add column if not exists price_band_buffer numeric not null default 2;
-- Shared drop points: an area that is one building; orders to it go to this address plus the customer's unit or name.
alter table delivery_areas add column if not exists drop_address text;

-- Spec cards: how one restaurant wants one size prepared.
create table if not exists account_specs (
  id text primary key default new_id('sp'),
  account_id text not null references business_accounts(id) on delete cascade,
  variant_id text not null references variants(id) on delete cascade,
  prep_option_id text references prep_options(id) on delete set null,
  portion_g int check (portion_g is null or portion_g between 20 and 5000),
  packing text not null default '' check (length(packing) <= 120),
  note text not null default '' check (length(note) <= 300),
  updated_at timestamptz not null default now(),
  unique (account_id, variant_id)
);
create index if not exists account_specs_account_idx on account_specs(account_id);

-- Chef's sourcing desk: requests for species or sizes outside the range, answered by the owner.
create table if not exists sourcing_requests (
  id text primary key default new_id('sr'),
  account_id text not null references business_accounts(id) on delete cascade,
  item text not null check (length(trim(item)) between 3 and 200),
  qty text not null default '' check (length(qty) <= 60),
  needed_by date,
  note text not null default '' check (length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'offered', 'declined', 'closed')),
  reply text not null default '' check (length(reply) <= 500),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists sourcing_requests_account_idx on sourcing_requests(account_id, created_at desc);

-- 3. Current schema: tables, rules, functions, security (schema.sql, unchanged)
-- Dipasaria platform schema for Supabase (PostgreSQL 15+).
-- Run this once in the SQL editor, then seed.sql. All business rules that money depends on
-- live in the SQL functions below; the Next.js server calls them with the service-role key.

set client_min_messages = warning;
create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function new_id(prefix text) returns text language sql volatile as $$
  select prefix || '_' || left(replace(gen_random_uuid()::text, '-', ''), 12);
$$;

create or replace function random_code(len int default 6) returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  out text := '';
  i int;
  -- gen_random_uuid() uses the cryptographically secure generator; 256 is a multiple of 32, so there is no bias
  b bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
begin
  if len > 32 then raise exception 'random_code: maximum length is 32'; end if;
  for i in 1..len loop
    out := out || substr(alphabet, 1 + (get_byte(b, i - 1) % 32), 1);
  end loop;
  return out;
end $$;

create or replace function normalize_phone(raw text) returns text language plpgsql immutable as $$
declare p text;
begin
  p := regexp_replace(coalesce(raw, ''), '[^0-9+]', '', 'g');
  if left(p, 1) = '+' then p := substr(p, 2); end if;
  if left(p, 3) = '620' then p := '62' || substr(p, 4); end if; -- "+62 0812…" is the same number as "0812…"
  if left(p, 1) = '0' then p := '62' || substr(p, 2); end if;
  if left(p, 1) = '8' then p := '62' || p; end if;
  return p;
end $$;

create or replace function jakarta_now() returns timestamp language sql stable as $$
  select (now() at time zone 'Asia/Jakarta');
$$;

-- ---------- tables ----------
create table if not exists settings (
  id int primary key default 1 check (id = 1),
  store_name text not null default 'Dipasaria',
  tagline text not null default '',
  tagline_en text,
  whatsapp_number text not null default '',
  bank_name text not null default '',
  bank_account text not null default '',
  bank_holder text not null default '',
  qris_image_url text,
  cutoff_time text not null default '20:00',
  min_order_retail numeric not null default 150000,
  min_order_business numeric not null default 750000,
  free_delivery_retail numeric not null default 250000,
  free_delivery_business numeric not null default 750000,
  catch_weight_buffer_pct numeric not null default 5,
  max_days_ahead int not null default 6,
  instagram text not null default '',
  address_line text not null default '',
  announcement text,
  announcement_en text,
  hero_image_url text,
  about_image_url text,
  -- minutes a household transfer/QRIS order with a known total has to be paid before it is cancelled automatically (0 = never)
  payment_window_minutes int not null default 120 check (payment_window_minutes between 0 and 10080),
  -- which automatic WhatsApp messages are sent to customers
  wa_events text[] not null default array['received','invoice','paid','delivering','reminder','cancelled','standing','delivered','claim','restock'],
  -- days a restaurant's tempo invoice may be past due before new tempo orders are refused
  terms_grace_days int not null default 3 check (terms_grace_days between 0 and 60)
);

create table if not exists categories (
  id text primary key default new_id('c'),
  slug text unique not null,
  name text not null,
  name_en text,
  description text not null default '',
  description_en text,
  sort int not null default 0,
  icon text not null default 'fish',
  image_url text,
  is_seafood boolean not null default true
);

create table if not exists products (
  id text primary key default new_id('p'),
  slug text unique not null,
  category_id text not null references categories(id),
  name text not null,
  name_en text,
  scientific_name text,
  aliases text[] not null default '{}',
  description text not null default '',
  description_en text,
  origin text not null default '',
  origin_en text,
  storage_class text not null check (storage_class in ('chilled','frozen','ambient')),
  storage_note text not null default '',
  storage_note_en text,
  is_catch_weight boolean not null default false,
  available_today boolean not null default true,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  image_url text,
  icon text not null default 'fish',
  sort int not null default 0
);

create table if not exists variants (
  id text primary key default new_id('v'),
  product_id text not null references products(id) on delete cascade,
  label text not null,
  label_en text,
  unit text not null check (unit in ('kg','pack','tray','pcs','bottle','crate','box')),
  min_qty numeric not null default 1,
  step_qty numeric not null default 1 check (step_qty > 0),
  price_retail numeric not null default 0,
  price_business numeric not null default 0,
  cost numeric not null default 0,
  stock_qty numeric,
  business_only boolean not null default false,
  is_active boolean not null default true,
  sort int not null default 0
);
create index if not exists variants_product_idx on variants(product_id);

create table if not exists prep_options (
  id text primary key default new_id('pp'),
  product_id text not null references products(id) on delete cascade,
  label text not null,
  label_en text,
  surcharge numeric not null default 0,
  note text,
  note_en text,
  sort int not null default 0
);

create table if not exists delivery_areas (
  id text primary key default new_id('a'),
  name text not null,
  fee numeric not null default 0,
  is_active boolean not null default true,
  sort int not null default 0
);

create table if not exists delivery_slots (
  id text primary key default new_id('s'),
  label text not null,
  start_time text not null,
  end_time text not null,
  segment text not null default 'all' check (segment in ('all','retail','business')),
  capacity int not null default 10,
  is_active boolean not null default true,
  sort int not null default 0
);

create table if not exists promos (
  id text primary key default new_id('pr'),
  code text unique not null,
  type text not null check (type in ('percent','fixed','free_delivery')),
  value numeric not null default 0,
  min_spend numeric not null default 0,
  segment text not null default 'all' check (segment in ('all','retail','business')),
  quota int,
  used_count int not null default 0,
  first_order_only boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  description text not null default ''
);

create table if not exists business_accounts (
  id text primary key default new_id('ba'),
  business_name text not null,
  contact_name text not null,
  phone text unique not null,
  address text not null default '',
  area_id text references delivery_areas(id),
  business_type text not null default '',
  discount_pct numeric not null default 0,
  payment_terms text not null default 'prepaid' check (payment_terms in ('prepaid','days3','weekly')),
  allow_cod boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','suspended')),
  access_code text,
  preferred_slot_id text references delivery_slots(id),
  notes text not null default '',
  applied_at timestamptz not null default now(),
  approved_at timestamptz,
  -- most a restaurant may owe on tempo (open invoices, including orders not yet delivered); null = no limit
  credit_limit numeric check (credit_limit is null or credit_limit >= 0)
);

create table if not exists business_sessions (
  token text primary key,
  account_id text not null references business_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists orders (
  id text primary key default new_id('o'),
  code text unique not null,
  segment text not null check (segment in ('retail','business')),
  account_id text references business_accounts(id),
  customer_name text not null,
  phone text not null,
  address text not null,
  area_id text references delivery_areas(id),
  area_name text not null default '',
  maps_url text,
  delivery_date date not null,
  slot_id text references delivery_slots(id),
  slot_label text not null default '',
  payment_method text not null check (payment_method in ('qris','transfer','cod','terms')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','awaiting_confirmation','paid','refund_due','void')),
  status text not null default 'new' check (status in ('new','confirmed','packing','delivering','completed','cancelled')),
  subtotal_est numeric not null default 0,
  discount numeric not null default 0,
  delivery_fee numeric not null default 0,
  total_est numeric not null default 0,
  subtotal_final numeric,
  total_final numeric,
  has_catch_weight boolean not null default false,
  weighed_at timestamptz,
  promo_code text,
  customer_note text not null default '',
  internal_note text not null default '',
  created_at timestamptz not null default now(),
  history jsonb not null default '[]'::jsonb,
  -- idempotency key from the checkout page: a retried or double-tapped submit returns the same order
  client_ref text unique,
  -- terms frozen at order time, so weighing re-prices with the promo and fee the customer agreed to
  promo_type text,
  promo_value numeric,
  -- unpaid by this time → cancelled automatically by expire_unpaid_orders(); null = never (weighed orders, accounts, COD, terms)
  pay_by timestamptz,
  -- the customer agreed at checkout to receive order updates on WhatsApp
  wa_opt_in boolean not null default true,
  -- if an item is short at the dawn auction: replace with similar / contact me first / just leave it out
  substitution text not null default 'contact' check (substitution in ('similar','contact','remove')),
  -- proof of delivery (delivery mode)
  delivered_at timestamptz,
  delivery_note text,
  cod_collected numeric check (cod_collected is null or cod_collected >= 0),
  -- tempo invoices: delivery date + the account's terms (3 or 7 days), fixed when the order is placed
  due_date date
);
create index if not exists orders_pay_by_idx on orders(pay_by) where payment_status = 'unpaid';

-- QRIS payments through a payment gateway (Midtrans). One row per QR code issued; the id is the gateway's order_id.
-- Only record_gateway_payment() marks an order paid from here, after the server has verified the result with the gateway.
create table if not exists payments (
  id text primary key,
  order_id text not null references orders(id) on delete cascade,
  provider text not null check (provider in ('midtrans', 'mock')),
  method text not null default 'qris',
  amount numeric not null check (amount > 0),
  amount_paid numeric,
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'failed', 'cancelled')),
  qr_string text,
  qr_url text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  raw jsonb
);
create index if not exists payments_order_idx on payments(order_id, created_at desc);

-- Outbox of automatic WhatsApp messages to customers. One row per (order, kind, dedupe), so a message is never sent
-- twice; `body` is the text as the customer reads it (also used for sending by hand when the API is not set up).
create table if not exists wa_messages (
  id text primary key,
  order_id text references orders(id) on delete cascade, -- null for messages not tied to an order (back-in-stock alerts)
  kind text not null check (kind in ('received','invoice','paid','delivering','reminder','cancelled','standing','delivered','claim','restock','statement')),
  dedupe text not null default '',
  phone text not null,
  template text not null,
  params jsonb not null default '[]'::jsonb,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','manual','skipped','pushed')),
  provider_id text,
  error text,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (order_id, kind, dedupe)
);
create index if not exists wa_messages_pending_idx on wa_messages(status, created_at) where status in ('queued','sending','failed');
-- The unique key above treats NULL order ids as all different, so messages without an order (back-in-stock alerts,
-- statements) need their own key or they could be queued twice.
create unique index if not exists wa_messages_no_order_key on wa_messages(kind, dedupe) where order_id is null;

create index if not exists orders_delivery_idx on orders(delivery_date, slot_id);
create index if not exists orders_phone_idx on orders(phone);
create index if not exists orders_account_idx on orders(account_id);

create table if not exists order_items (
  id text primary key default new_id('oi'),
  order_id text not null references orders(id) on delete cascade,
  product_id text not null,
  variant_id text not null,
  category_id text not null,
  product_name text not null,
  variant_label text not null,
  unit text not null,
  storage_class text not null,
  is_catch_weight boolean not null default false,
  qty_ordered numeric not null,
  qty_final numeric,
  unit_price numeric not null,
  prep_option_id text,
  prep_label text,
  prep_surcharge numeric not null default 0,
  unit_cost numeric not null default 0,
  line_total_est numeric not null,
  line_total_final numeric,
  -- stock was deducted for this line at order time (only these lines give stock back on cancel)
  stock_reserved boolean not null default false
);
create index if not exists order_items_order_idx on order_items(order_id);

-- Standing orders: a business account's recurring order (items, weekdays, slot, payment).
-- A scheduled job (src/app/api/cron/standing-orders) turns the next day's due standing orders into real
-- orders through place_order; standing_order_runs records each attempt and its unique key makes the run idempotent.
create table if not exists standing_orders (
  id text primary key,
  -- the restaurant that owns it; null for a household's weekly box (customer_id is set instead, see below)
  account_id text references business_accounts(id) on delete cascade,
  name text not null default 'Pesanan rutin',
  weekdays int[] not null check (array_length(weekdays, 1) between 1 and 7 and weekdays <@ array[1,2,3,4,5,6,7]),
  slot_id text not null references delivery_slots(id),
  payment_method text not null check (payment_method in ('qris','transfer','cod','terms')),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) > 0),
  status text not null default 'active' check (status in ('active','paused')),
  skip_dates date[] not null default '{}',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists standing_orders_account_idx on standing_orders(account_id);

create table if not exists standing_order_runs (
  id text primary key,
  standing_order_id text not null references standing_orders(id) on delete cascade,
  delivery_date date not null,
  order_id text references orders(id) on delete set null,
  order_code text,
  error text,
  -- items left out because they were unavailable that night (the rest of the order still goes out)
  note text,
  created_at timestamptz not null default now(),
  unique (standing_order_id, delivery_date)
);

-- Failed business logins, for the lockout in business_login (5 failures per phone per 15 minutes).
create table if not exists login_attempts (
  phone text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_phone_idx on login_attempts(phone, at);

-- Request counters for rate limits on public endpoints (checkout, login, account applications).
create table if not exists rate_hits (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists rate_hits_key_idx on rate_hits(key, at);

-- Application errors (server and browser), grouped by fingerprint so a repeating error is one row with a count.
create table if not exists error_events (
  fingerprint text primary key,
  source text not null,
  message text not null,
  path text not null default '',
  digest text,
  detail text,
  count int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  resolved boolean not null default false
);
create index if not exists error_events_last_idx on error_events(resolved, last_at desc);

-- Last run of each scheduled job, for the system page.
create table if not exists job_runs (
  job text primary key,
  last_at timestamptz not null default now(),
  result text not null default ''
);


-- Household customer accounts: a phone number verified with a one-time WhatsApp code. Orders stay linked by phone,
-- so a customer sees every order placed with their number, including guest orders from before they signed in.
create table if not exists customers (
  id text primary key default new_id('cu'),
  phone text unique not null,
  name text not null default '',
  marketing_opt_in boolean not null default false,
  marketing_opt_in_at timestamptz,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create table if not exists customer_addresses (
  id text primary key default new_id('ca'),
  customer_id text not null references customers(id) on delete cascade,
  label text not null default 'Rumah',
  recipient text not null default '',
  address text not null,
  area_id text references delivery_areas(id) on delete set null,
  maps_url text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists customer_addresses_idx on customer_addresses(customer_id);
-- Only a hash of the session token and of the login code is stored.
create table if not exists customer_sessions (
  token_hash text primary key,
  customer_id text not null references customers(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists login_codes (
  phone text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);

-- Freshness-guarantee claims: reported by the customer from the order page within the window after delivery,
-- decided by the owner. Photos are small JPEGs (compressed in the browser) stored as data URLs.
-- Household weekly boxes: a standing order owned by a household customer instead of a restaurant. Added here (after
-- the customer tables exist) and idempotently, so re-running this file upgrades an existing project.
alter table standing_orders alter column account_id drop not null;
alter table standing_orders add column if not exists customer_id text references customers(id) on delete cascade;
alter table standing_orders add column if not exists address_id text references customer_addresses(id) on delete set null;
alter table standing_orders add column if not exists every_weeks int not null default 1;
alter table standing_orders add column if not exists anchor_date date;
alter table standing_orders add column if not exists paused_reason text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'standing_orders_owner_check') then
    alter table standing_orders add constraint standing_orders_owner_check check ((account_id is null) <> (customer_id is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'standing_orders_every_weeks_check') then
    alter table standing_orders add constraint standing_orders_every_weeks_check check (every_weeks in (1, 2));
  end if;
end $$;
create index if not exists standing_orders_customer_idx on standing_orders(customer_id);

-- Trader's-pick boxes: a product whose contents the owner sets each week after seeing the auction.
alter table products add column if not exists curated boolean not null default false;
alter table products add column if not exists weekly_contents text not null default '';
alter table products add column if not exists weekly_contents_en text;
alter table products add column if not exists weekly_contents_at timestamptz;
-- Gift orders: delivered to someone else, with a card message and no prices in the parcel. gift_message is not null
-- for every gift (empty when there is no card text); recipient_phone is for the courier.
alter table orders add column if not exists recipient_phone text;
alter table orders add column if not exists gift_from text;
alter table orders add column if not exists gift_message text;

-- Seasonal pre-orders: a campaign page per occasion (New Year's Eve, Chinese New Year, Lebaran) with its own products.
-- Ordering opens on opens_on and closes at the shop cut-off on order_by, before deliveries start; delivery is on a
-- day between deliver_from and deliver_to (beyond the usual days ahead). Quantities are limited with variant stock.
-- Products of a campaign are fixed-price, so the order total is known and can be paid in advance.
create table if not exists campaigns (
  id text primary key default new_id('cm'),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  name text not null check (length(name) between 2 and 80),
  name_en text,
  intro text not null default '',
  intro_en text,
  image_url text,
  opens_on date not null,
  order_by date not null,
  deliver_from date not null,
  deliver_to date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (opens_on <= order_by and order_by < deliver_from and deliver_from <= deliver_to and deliver_to - deliver_from <= 13)
);
alter table products add column if not exists campaign_id text references campaigns(id) on delete set null;
alter table orders add column if not exists campaign_id text references campaigns(id) on delete set null;
create index if not exists orders_campaign_idx on orders(campaign_id) where campaign_id is not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_campaign_fixed_price') then
    alter table products add constraint products_campaign_fixed_price check (campaign_id is null or not is_catch_weight);
  end if;
end $$;

create table if not exists claims (
  id text primary key default new_id('cl'),
  order_id text not null references orders(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  reason text not null check (reason in ('not_fresh','wrong_item','short_weight','damaged','missing','other')),
  note text not null default '',
  photos jsonb not null default '[]'::jsonb,
  status text not null default 'open' check (status in ('open','replace','refund','declined')),
  resolution_note text not null default '',
  refund_amount numeric check (refund_amount is null or refund_amount >= 0),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists claims_order_idx on claims(order_id);
create index if not exists claims_status_idx on claims(status, created_at desc);

-- "Kabari saya": customers waiting for a sold-out product; notified once when it is available again.
create table if not exists stock_alerts (
  id text primary key default new_id('sa'),
  product_id text not null references products(id) on delete cascade,
  phone text not null,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  unique (product_id, phone)
);

-- Dawn buying log: what was actually bought (and at what price), and what was left over or thrown away.
create table if not exists purchases (
  id text primary key default new_id('pu'),
  delivery_date date not null,
  product_id text not null references products(id),
  kind text not null default 'purchase' check (kind in ('purchase','leftover','waste')),
  qty numeric not null check (qty > 0),
  unit text not null,
  total_cost numeric not null default 0 check (total_cost >= 0),
  supplier text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists purchases_date_idx on purchases(delivery_date);

-- Lot records: every purchase gets a lot code (L-YYMMDD-NN, numbered per delivery date), the time it was bought and
-- an optional photo (stored in Supabase Storage; photo_path is the object, photo_url the public address).
alter table purchases add column if not exists lot_code text;
alter table purchases add column if not exists bought_at timestamptz;
alter table purchases add column if not exists photo_url text;
alter table purchases add column if not exists photo_path text;
create unique index if not exists purchases_lot_code_key on purchases(lot_code) where lot_code is not null;
create or replace function assign_lot_code() returns trigger language plpgsql as $$
declare n int;
begin
  if new.kind <> 'purchase' or new.lot_code is not null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('lot:' || new.delivery_date::text));
  select coalesce(max(substring(lot_code from '-(\d+)$')::int), 0) + 1 into n from purchases
   where delivery_date = new.delivery_date and lot_code is not null;
  new.lot_code := 'L-' || to_char(new.delivery_date, 'YYMMDD') || '-' || lpad(n::text, 2, '0');
  new.bought_at := coalesce(new.bought_at, now());
  return new;
end $$;
drop trigger if exists purchases_lot_code on purchases;
create trigger purchases_lot_code before insert on purchases for each row execute function assign_lot_code();

-- ---------- restaurant receivables ----------
-- Money received from a restaurant against its tempo invoices (one transfer can settle several orders).
create table if not exists account_payments (
  id text primary key default new_id('ap'),
  account_id text not null references business_accounts(id) on delete cascade,
  amount numeric not null check (amount > 0 and amount <= 1000000000),
  paid_on date not null,
  method text not null default 'transfer' check (method in ('transfer','cash','qris','giro','va','other')),
  reference text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists account_payments_account_idx on account_payments(account_id, paid_on);

-- Which payment settled which invoice, oldest invoice first (written only by allocate_account_credit()).
create table if not exists payment_allocations (
  id text primary key default new_id('pa'),
  payment_id text not null references account_payments(id) on delete cascade,
  order_id text not null references orders(id) on delete cascade,
  amount numeric not null check (amount > 0),
  created_at timestamptz not null default now()
);
create index if not exists payment_allocations_order_idx on payment_allocations(order_id);
create index if not exists payment_allocations_payment_idx on payment_allocations(payment_id);

-- Agreed price per restaurant and product size, for a period; replaces the wholesale price and account discount.
create table if not exists contract_prices (
  id text primary key default new_id('cp'),
  account_id text not null references business_accounts(id) on delete cascade,
  variant_id text not null references variants(id) on delete cascade,
  price numeric not null check (price > 0),
  starts_on date not null,
  ends_on date check (ends_on is null or ends_on >= starts_on),
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (account_id, variant_id, starts_on)
);
create index if not exists contract_prices_account_idx on contract_prices(account_id);

-- Virtual-account transfers (bank_transfer at the gateway) next to QRIS. A gateway payment belongs either to an order
-- or to a restaurant account (paying its open invoices from the statement link); va_bank/va_number are the account
-- number the customer transfers to.
alter table payments alter column order_id drop not null;
alter table payments add column if not exists account_id text references business_accounts(id) on delete cascade;
alter table payments add column if not exists va_bank text;
alter table payments add column if not exists va_number text;
create index if not exists payments_account_idx on payments(account_id, created_at desc) where account_id is not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'payments_owner_check') then
    alter table payments add constraint payments_owner_check check ((order_id is null) <> (account_id is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_method_check') then
    alter table payments add constraint payments_method_check check (method in ('qris', 'va'));
  end if;
  -- restaurant payments may arrive by virtual account
  alter table account_payments drop constraint if exists account_payments_method_check;
  alter table account_payments add constraint account_payments_method_check check (method in ('transfer','cash','qris','giro','va','other'));
end $$;

-- Money given back to a customer: amount, date, how, the bank reference and a photo of the proof. Recording one on an
-- order waiting for a refund closes it (payment status "void").
create table if not exists refunds (
  id text primary key default new_id('rf'),
  order_id text not null references orders(id) on delete cascade,
  claim_id text references claims(id) on delete set null,
  amount numeric not null check (amount > 0 and amount <= 1000000000),
  refunded_on date not null,
  method text not null check (method in ('transfer','cash','qris','va','other')),
  reference text not null default '',
  proof text,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists refunds_order_idx on refunds(order_id);
create index if not exists refunds_date_idx on refunds(refunded_on);

-- Tax-invoice details (NPWP, the name and address registered with it) for restaurants, hotels and caterers, and the
-- seller's own, printed on invoices, statements and quotations.
alter table business_accounts add column if not exists npwp text;
alter table business_accounts add column if not exists tax_name text;
alter table business_accounts add column if not exists tax_address text;
-- Daily pricing: the gross margin each price list aims for (Harga hari ini suggests prices from the morning's cost)
alter table settings add column if not exists target_margin_retail numeric not null default 20;
alter table settings add column if not exists target_margin_business numeric not null default 12;
-- App notifications (web push) as a free channel next to WhatsApp, chosen per message type. A browser is linked to one
-- order (from its tracking page, which needs the order code and phone) or to a phone number (only from a signed-in
-- household or restaurant account, so nobody can receive another person's updates). Messages delivered this way are
-- kept in the outbox with status 'pushed'.
alter table settings add column if not exists notify_channels jsonb not null default '{}'::jsonb;
alter table settings add column if not exists wa_cost_idr numeric not null default 396;
create table if not exists push_subscriptions (
  id text primary key default new_id('ps'),
  endpoint text not null check (endpoint ~ '^https?://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 16 and 30),
  order_id text references orders(id) on delete cascade,
  phone text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  constraint push_subscriptions_scope check ((order_id is null) <> (phone is null))
);
create unique index if not exists push_subscriptions_key on push_subscriptions(endpoint, coalesce(order_id, ''), coalesce(phone, ''));
create index if not exists push_subscriptions_order_idx on push_subscriptions(order_id) where order_id is not null;
create index if not exists push_subscriptions_phone_idx on push_subscriptions(phone) where phone is not null;
do $$ begin
  alter table wa_messages drop constraint if exists wa_messages_status_check;
  alter table wa_messages add constraint wa_messages_status_check check (status in ('queued','sending','sent','failed','manual','skipped','pushed'));
end $$;
-- Corporate gift batches: a company sends the same gift to many recipients in one go. Each recipient gets an ordinary
-- gift order (the company pays, the recipient's address and number, the card text); the batch groups them for one
-- bill and one delivery report. place_gift_batch creates them all in one transaction: all or none.
create table if not exists gift_batches (
  id text primary key default new_id('gb'),
  code text not null unique,
  account_id text not null references business_accounts(id),
  sender_name text not null check (length(trim(sender_name)) between 2 and 60),
  variant_id text not null references variants(id),
  prep_option_id text references prep_options(id),
  payment_method text not null check (payment_method in ('terms', 'transfer')),
  recipients int not null check (recipients between 1 and 300),
  total_est numeric not null default 0,
  client_ref text unique,
  created_by text not null default '',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists gift_batches_account_idx on gift_batches(account_id, created_at desc);
alter table orders add column if not exists gift_batch_id text references gift_batches(id) on delete set null;
create index if not exists orders_gift_batch_idx on orders(gift_batch_id) where gift_batch_id is not null;

-- Lot on each order line (chosen at packing when a product has several lots that day; filled in automatically when it
-- has one, at the latest when the order leaves). Core temperature at packing and at dispatch, per order.
alter table order_items add column if not exists lot_code text;
-- photo of the line on the scale, taken when weighing and shown to the customer with the final invoice
alter table order_items add column if not exists photo_url text;
alter table order_items add column if not exists photo_path text;
alter table orders add column if not exists temp_packed numeric;
alter table orders add column if not exists temp_dispatch numeric;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_temps_range') then
    alter table orders add constraint orders_temps_range check ((temp_packed is null or temp_packed between -30 and 15) and (temp_dispatch is null or temp_dispatch between -30 and 15));
  end if;
end $$;

-- Supplier documents (halal and NKV certificates, others) with their validity, shown on invoices for lots bought from
-- that supplier. The file is in Supabase Storage (private bucket "documents"); supplier matches the buying log's name.
create table if not exists supplier_documents (
  id text primary key default new_id('sd'),
  supplier text not null check (length(trim(supplier)) between 2 and 80),
  kind text not null check (kind in ('halal', 'nkv', 'other')),
  number text not null default '',
  valid_until date,
  file_path text not null,
  file_name text not null default '',
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  created_at timestamptz not null default now()
);
create index if not exists supplier_documents_supplier_idx on supplier_documents(lower(supplier));
-- File storage for lot photos (public) and supplier documents (private, opened through short-lived signed links).
-- Only on Supabase, where the storage schema exists; a plain PostgreSQL test database skips this.
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public) values ('lot-photos', 'lot-photos', true) on conflict (id) do nothing;
    insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do nothing;
  end if;
end $$;
alter table settings add column if not exists npwp text;
alter table settings add column if not exists legal_name text;
-- seller identity (footer, terms of sale) and weekdays without deliveries (1 = Monday … 7 = Sunday)
alter table settings add column if not exists nib text;
alter table settings add column if not exists legal_address text;
alter table settings add column if not exists closed_weekdays smallint[] not null default '{}';

-- Quotations for restaurants, hotels and caterers: agreed prices per size, an acceptance deadline and a price period.
-- Accepting from the signed link turns the lines into contract prices (creating a pending account for a prospect).
create table if not exists quotes (
  id text primary key default new_id('qt'),
  code text not null unique,
  account_id text references business_accounts(id) on delete set null,
  business_name text not null check (length(business_name) between 2 and 120),
  contact_name text not null default '',
  phone text not null default '',
  address text not null default '',
  business_type text not null default '',
  npwp text,
  tax_name text,
  tax_address text,
  lines jsonb not null default '[]'::jsonb,
  valid_until date not null,
  price_from date not null,
  price_to date,
  note text not null default '',
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  accepted_at timestamptz,
  accepted_name text,
  created_at timestamptz not null default now(),
  check (price_to is null or price_to >= price_from)
);
create index if not exists quotes_account_idx on quotes(account_id);

-- Ratings after delivery: one per order, given by the customer who placed it (order code + phone), with optional
-- stars per product. Product pages show the average once there are enough.
create table if not exists ratings (
  id text primary key default new_id('rt'),
  order_id text not null unique references orders(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists rating_items (
  rating_id text not null references ratings(id) on delete cascade,
  product_id text not null references products(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  primary key (rating_id, product_id)
);
create index if not exists rating_items_product_idx on rating_items(product_id);
create index if not exists ratings_created_idx on ratings(created_at desc);

-- Anonymous visit funnel: one counter per day and step (and per product for views and add-to-cart).
-- No visitor id, IP address or cookie is stored: these are counts, not personal data.
create table if not exists funnel_daily (
  day date not null,
  event text not null check (event in ('visit','product_view','add_to_cart','checkout_start','order_placed')),
  product_id text not null default '',
  n int not null default 0 check (n >= 0),
  primary key (day, event, product_id)
);

-- Supabase Auth users allowed into the back-office.
create table if not exists admins (
  user_id uuid primary key,
  label text not null default '',
  created_at timestamptz not null default now()
);

-- Staff (packer, driver, finance) sign in with a one-time code sent to their WhatsApp number, like households, but
-- through their own tables and functions: a staff code never opens a customer session or the other way round. The
-- owner keeps the email login (admins). Sessions last 12 hours; deactivating a member ends their sessions.
create table if not exists staff (
  id text primary key default new_id('st'),
  name text not null check (length(trim(name)) between 2 and 60),
  phone text not null unique,
  role text not null check (role in ('finance', 'packer', 'driver')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create table if not exists staff_login_codes (
  phone text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists staff_sessions (
  token_hash text primary key,
  staff_id text not null references staff(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists staff_sessions_staff_idx on staff_sessions(staff_id);

-- Who changed what: prices, payments, weights, refunds, cancellations, settings and the team. Written by the
-- back-office actions; read by the owner on Aktivitas.
create table if not exists activity_log (
  id text primary key default new_id('al'),
  at timestamptz not null default now(),
  actor_id text not null,
  actor_name text not null,
  role text not null,
  action text not null,
  target text not null default '',
  detail jsonb not null default '{}'::jsonb
);
create index if not exists activity_log_at_idx on activity_log(at desc);

-- Weekly price bands: a restaurant price fixed until this date (inclusive), set on Harga hari ini. A change before
-- then needs a reason (logged). The households' price is not affected.
alter table variants add column if not exists business_price_until date;
-- margin buffer (percentage points) added to the wholesale target when suggesting a price fixed for a week
alter table settings add column if not exists price_band_buffer numeric not null default 2;
-- Shared drop points: an area that is one building (an apartment tower, an office lobby). Orders to it go to this
-- address, with the customer's unit or name added; its fee is the area's fee.
alter table delivery_areas add column if not exists drop_address text;

-- Spec cards: how one restaurant wants one size prepared (cut, portion weight, packing), agreed with its chef. Shown
-- on the order, the packing sheet and the cleaning partner's sheet, and used as the default preparation when ordering.
create table if not exists account_specs (
  id text primary key default new_id('sp'),
  account_id text not null references business_accounts(id) on delete cascade,
  variant_id text not null references variants(id) on delete cascade,
  prep_option_id text references prep_options(id) on delete set null,
  portion_g int check (portion_g is null or portion_g between 20 and 5000),
  packing text not null default '' check (length(packing) <= 120),
  note text not null default '' check (length(note) <= 300),
  updated_at timestamptz not null default now(),
  unique (account_id, variant_id)
);
create index if not exists account_specs_account_idx on account_specs(account_id);

-- Chef's sourcing desk: a restaurant asks for a species or size outside the range; the owner answers the same day.
create table if not exists sourcing_requests (
  id text primary key default new_id('sr'),
  account_id text not null references business_accounts(id) on delete cascade,
  item text not null check (length(trim(item)) between 3 and 200),
  qty text not null default '' check (length(qty) <= 60),
  needed_by date,
  note text not null default '' check (length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'offered', 'declined', 'closed')),
  reply text not null default '' check (length(reply) <= 500),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists sourcing_requests_account_idx on sourcing_requests(account_id, created_at desc);

-- ---------- row level security ----------
-- Everything is denied to anon. Authenticated users listed in admins may read and write
-- through the Supabase client; the Next.js server uses the service role (bypasses RLS)
-- and is the only path customers' requests take.
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- Data-integrity rules, added idempotently so upgraded projects get them too. NOT VALID: enforced for every new
-- write without failing on old rows.
do $$
declare c record;
begin
  for c in select * from (values
    ('variants', 'variants_prices_nonneg', 'check (price_retail >= 0 and price_business >= 0 and cost >= 0)'),
    ('variants', 'variants_min_qty_pos', 'check (min_qty > 0)'),
    ('variants', 'variants_stock_nonneg', 'check (stock_qty is null or stock_qty >= 0)'),
    ('prep_options', 'prep_surcharge_nonneg', 'check (surcharge >= 0)'),
    ('delivery_areas', 'areas_fee_nonneg', 'check (fee >= 0)'),
    ('delivery_slots', 'slots_capacity_nonneg', 'check (capacity >= 0)'),
    ('promos', 'promos_value_valid', 'check (value >= 0 and (type <> ''percent'' or value <= 100))'),
    ('business_accounts', 'accounts_discount_range', 'check (discount_pct between 0 and 100)'),
    ('settings', 'settings_cutoff_format', 'check (cutoff_time ~ ''^([01][0-9]|2[0-3]):[0-5][0-9]$'')'),
    ('settings', 'settings_payment_window_range', 'check (payment_window_minutes between 0 and 10080)'),
    ('settings', 'settings_target_margin_range', 'check (target_margin_retail between 0 and 80 and target_margin_business between 0 and 80)'),
    ('settings', 'settings_wa_cost_range', 'check (wa_cost_idr between 0 and 100000)'),
    ('settings', 'settings_band_buffer_range', 'check (price_band_buffer between 0 and 20)')
  ) as t(tbl, name, def) loop
    if not exists (select 1 from pg_constraint where conname = c.name) then
      execute format('alter table %I add constraint %I %s not valid', c.tbl, c.name, c.def);
    end if;
  end loop;
end $$;

-- One promo per code regardless of letter case (checkout matches codes case-insensitively).
do $$ begin
  create unique index if not exists promos_code_upper_key on promos (upper(code));
exception when unique_violation then
  raise notice 'promos: two codes differ only in letter case; rename one, then re-run this file';
end $$;

-- Cleanup deletes and lookups on these columns run on every login.
create index if not exists login_attempts_at_idx on login_attempts(at);
create index if not exists rate_hits_at_idx on rate_hits(at);
create index if not exists business_sessions_expires_idx on business_sessions(expires_at);
create index if not exists customer_sessions_expires_idx on customer_sessions(expires_at);

do $$
declare t text;
begin
  for t in select unnest(array['settings','categories','products','variants','prep_options','delivery_areas','delivery_slots','promos','business_accounts','business_sessions','orders','order_items','admins','standing_orders','standing_order_runs','login_attempts','rate_hits','error_events','job_runs','payments','wa_messages','customers','customer_addresses','customer_sessions','login_codes','claims','stock_alerts','purchases','account_payments','payment_allocations','contract_prices','funnel_daily','ratings','rating_items','campaigns','refunds','quotes','supplier_documents','staff','staff_login_codes','staff_sessions','activity_log','push_subscriptions','gift_batches','account_specs','sourcing_requests']) loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- ---------- order placement ----------
-- Indonesian unit labels for customer-facing error messages ("tray" -> "rak").
create or replace function unit_label(u text) returns text language sql immutable as $$
  select case u when 'pack' then 'kemasan' when 'tray' then 'rak' when 'pcs' then 'buah' when 'bottle' then 'botol'
                when 'crate' then 'peti' when 'box' then 'kotak' else u end;
$$;

-- p_batch_id: the order is one recipient of a corporate gift batch (place_gift_batch): the per-order minimum does not
-- apply (the batch as a whole is the purchase) and the order is linked to its batch. Callable by the server only.
drop function if exists place_order(jsonb, text);
create or replace function place_order(p jsonb, p_account_id text default null, p_batch_id text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  s settings%rowtype;
  acc business_accounts%rowtype;
  seg text;
  jnow timestamp := jakarta_now();
  first_date date;
  d date;
  area delivery_areas%rowtype;
  slot delivery_slots%rowtype;
  used int;
  line jsonb;
  prod products%rowtype;
  var variants%rowtype;
  prep prep_options%rowtype;
  has_prep boolean;
  q numeric;
  price numeric;
  v_subtotal numeric := 0;
  has_catch boolean := false;
  promo promos%rowtype;
  has_promo boolean := false;
  v_discount numeric := 0;
  v_fee numeric;
  v_total numeric;
  min_order numeric;
  oid text := new_id('o');
  v_code text;
  v_phone text;
  pm text;
  threshold numeric;
  items_count int := 0;
  existing text;
  rawq numeric;
  v_ref text := nullif(trim(coalesce(p->>'client_ref', '')), '');
  v_maps text := nullif(trim(coalesce(p->>'maps_url', '')), '');
  v_gift boolean := coalesce(p->>'is_gift', '') = 'true';
  v_rphone text;
  cprice numeric;
  ex record;
  camp campaigns%rowtype;
  n_camp int;
  v_camp text;
  v_address text;
begin
  -- Idempotency: the same checkout submission never creates a second order.
  if v_ref is not null then
    if length(v_ref) > 64 then raise exception 'Permintaan tidak valid. Muat ulang halaman, lalu coba lagi.'; end if;
    perform pg_advisory_xact_lock(hashtext('ref:' || v_ref));
    select id into existing from orders where client_ref = v_ref;
    if existing is not null then return existing; end if;
  end if;
  select * into s from settings where id = 1;
  if p_account_id is not null then
    select * into acc from business_accounts where id = p_account_id and status = 'approved';
    if not found then raise exception 'Akun bisnis tidak valid.'; end if;
    seg := 'business';
  else
    seg := 'retail';
  end if;

  if coalesce(trim(p->>'customer_name'), '') = '' then raise exception 'Nama penerima wajib diisi.'; end if;
  v_phone := normalize_phone(p->>'phone');
  if v_phone !~ '^62[0-9]{8,13}$' then raise exception 'Nomor WhatsApp tidak valid. Periksa lagi nomor Anda.'; end if;
  if coalesce(trim(p->>'address'), '') = '' then raise exception 'Alamat pengiriman wajib diisi.'; end if;
  if length(p->>'customer_name') > 80 or length(p->>'address') > 400 or length(coalesce(p->>'customer_note', '')) > 400 then
    raise exception 'Teks terlalu panjang. Nama maksimal 80 karakter, alamat dan catatan maksimal 400 karakter.';
  end if;
  -- Only Google Maps links are kept (they are shown to the courier as a clickable link).
  if v_maps is not null and (length(v_maps) > 300 or v_maps !~* '^https://(maps\.app\.goo\.gl|goo\.gl/maps|(www\.)?google\.[a-z.]+/maps|maps\.google\.[a-z.]+)/') then
    v_maps := null;
  end if;
  if jsonb_array_length(coalesce(p->'lines', '[]'::jsonb)) = 0 then raise exception 'Keranjang Anda masih kosong. Tambahkan produk terlebih dahulu.'; end if;

  -- delivery date vs cut-off; a pre-order (any line from a seasonal campaign) uses the campaign's delivery days instead
  d := (p->>'delivery_date')::date;
  first_date := jnow::date + case when jnow::time < s.cutoff_time::time then 1 else 2 end;
  select count(distinct pr.campaign_id), min(pr.campaign_id) into n_camp, v_camp
    from jsonb_array_elements(p->'lines') l join variants v on v.id = l->>'variant_id' join products pr on pr.id = v.product_id
   where pr.campaign_id is not null;
  if n_camp > 1 then raise exception 'Satu pesanan hanya dapat berisi produk dari satu pre-order musiman.'; end if;
  if n_camp = 1 then
    select * into camp from campaigns where id = v_camp;
    if not camp.is_active or jnow::date < camp.opens_on then raise exception 'Pre-order % belum dibuka.', camp.name; end if;
    if jnow::date > camp.order_by or (jnow::date = camp.order_by and jnow::time >= s.cutoff_time::time) then
      raise exception 'Pre-order % sudah ditutup.', camp.name;
    end if;
    if d < greatest(first_date, camp.deliver_from) or d > camp.deliver_to then
      raise exception 'Pre-order % dikirim tanggal % sampai %. Pilih salah satu tanggal tersebut.', camp.name,
        to_char(greatest(first_date, camp.deliver_from), 'DD/MM/YYYY'), to_char(camp.deliver_to, 'DD/MM/YYYY');
    end if;
  elsif d < first_date or d > jnow::date + s.max_days_ahead then
    raise exception 'Tanggal pengiriman tidak tersedia. Pilih tanggal lain. Untuk pengiriman besok, pesan sebelum pukul % WIB.', replace(s.cutoff_time, ':', '.');
  elsif extract(isodow from d)::smallint = any(coalesce(s.closed_weekdays, '{}')) then
    raise exception 'Tidak ada pengiriman pada tanggal %. Pilih hari lain.', to_char(d, 'DD/MM/YYYY');
  end if;

  select * into area from delivery_areas where id = p->>'area_id' and is_active;
  if not found then raise exception 'Wilayah pengiriman tidak valid.'; end if;
  -- a shared drop point: the building's address, then the customer's unit or name (what they typed)
  v_address := trim(p->>'address');
  if nullif(trim(coalesce(area.drop_address, '')), '') is not null then
    v_address := trim(area.drop_address) || ' · ' || v_address;
  end if;

  select * into slot from delivery_slots where id = p->>'slot_id' and is_active and (segment = 'all' or segment = seg);
  if not found then raise exception 'Jam pengiriman ini tidak tersedia untuk pesanan Anda. Pilih jam lain.'; end if;
  perform pg_advisory_xact_lock(hashtext(d::text || slot.id));
  select count(*) into used from orders where delivery_date = d and slot_id = slot.id and status <> 'cancelled';
  if used >= slot.capacity then raise exception 'Jam pengiriman ini sudah penuh. Pilih jam lain.'; end if;

  pm := p->>'payment_method';
  if pm not in ('qris','transfer','cod','terms') then raise exception 'Metode pembayaran tidak valid. Pilih metode pembayaran lain.'; end if;
  if pm = 'cod' and not (seg = 'business' and acc.allow_cod) then raise exception 'Bayar di tempat (COD) hanya tersedia untuk akun bisnis yang telah disetujui. Pilih metode pembayaran lain.'; end if;
  if pm = 'terms' and not (seg = 'business' and acc.payment_terms <> 'prepaid') then raise exception 'Pembayaran tempo hanya tersedia untuk akun bisnis dengan fasilitas tempo. Pilih metode pembayaran lain.'; end if;
  -- a pre-order is paid before the auction: never cash at the door
  if n_camp = 1 and pm = 'cod' then raise exception 'Pre-order dibayar di muka: bayar di tempat (COD) tidak tersedia.'; end if;
  -- a gift is paid by the sender: the recipient must never be asked for money at the door
  if v_gift then
    if pm = 'cod' then raise exception 'Hadiah dibayar oleh pengirim. Pilih QRIS atau transfer.'; end if;
    v_rphone := normalize_phone(p->>'recipient_phone');
    if v_rphone !~ '^62[0-9]{8,13}$' then raise exception 'Nomor WhatsApp penerima hadiah tidak valid. Periksa lagi nomornya.'; end if;
    if length(coalesce(p->>'gift_message', '')) > 300 or length(coalesce(p->>'gift_from', '')) > 60 then
      raise exception 'Pesan kartu maksimal 300 karakter. Nama pengirim maksimal 60 karakter.';
    end if;
  end if;

  -- unique order code, then the header row (totals are filled in after the lines)
  loop
    v_code := 'DP-' || to_char(d, 'YYMMDD') || '-' || random_code(4);
    exit when not exists (select 1 from orders where orders.code = v_code);
  end loop;
  insert into orders (id, code, segment, account_id, customer_name, phone, address, area_id, area_name, maps_url, delivery_date,
    slot_id, slot_label, payment_method, payment_status, status, customer_note, history, client_ref, wa_opt_in, substitution,
    recipient_phone, gift_from, gift_message, campaign_id)
  values (oid, v_code, seg, acc.id, trim(p->>'customer_name'), v_phone, v_address, area.id, area.name, v_maps, d,
    slot.id, slot.label || ' ' || replace(slot.start_time, ':', '.') || '–' || replace(slot.end_time, ':', '.'), pm, 'unpaid', 'new', coalesce(trim(p->>'customer_note'), ''),
    jsonb_build_array(jsonb_build_object('status', 'new', 'at', now())), v_ref, coalesce(p->>'wa_opt_in', 'true') <> 'false',
    case when p->>'substitution' in ('similar','contact','remove') then p->>'substitution' else 'contact' end,
    case when v_gift then v_rphone end, case when v_gift then nullif(trim(coalesce(p->>'gift_from', '')), '') end,
    case when v_gift then trim(coalesce(p->>'gift_message', '')) end, case when n_camp = 1 then camp.id end);

  -- lines
  for line in select value from jsonb_array_elements(p->'lines') order by value->>'variant_id', value->>'prep_option_id' loop
    select * into var from variants where id = line->>'variant_id' and is_active for update;
    if not found then raise exception 'Salah satu produk sudah tidak tersedia.'; end if;
    select * into prod from products where id = var.product_id and is_active;
    if not found then raise exception 'Salah satu produk sudah tidak tersedia.'; end if;
    if not prod.available_today then raise exception '% habis hari ini.', prod.name; end if;
    if var.business_only and seg <> 'business' then raise exception '% (%) khusus untuk akun bisnis.', prod.name, var.label; end if;

    -- Quantity must be a real, positive number within the per-line ceiling (NaN and Infinity are rejected).
    begin rawq := (line->>'qty')::numeric; exception when others then rawq := null; end;
    if rawq is null or rawq = 'NaN'::numeric or rawq <= 0 then raise exception '%: jumlah tidak valid.', prod.name; end if;
    if rawq > 500 then raise exception '%: maksimal 500 % per pesanan. Untuk jumlah lebih besar, hubungi kami melalui WhatsApp.', prod.name, unit_label(var.unit); end if;
    q := var.min_qty + greatest(0, round((rawq - var.min_qty) / var.step_qty)) * var.step_qty;
    if q < var.min_qty then raise exception '%: jumlah minimal % %.', prod.name, replace(trim_scale(var.min_qty)::text, '.', ','), unit_label(var.unit); end if;
    if var.stock_qty is not null and q > var.stock_qty then
      raise exception '% (%): stok tersisa % %.', prod.name, var.label, replace(trim_scale(var.stock_qty)::text, '.', ','), unit_label(var.unit);
    end if;

    has_prep := false;
    if coalesce(line->>'prep_option_id', '') <> '' then
      select * into prep from prep_options where id = line->>'prep_option_id' and product_id = prod.id;
      if not found then raise exception '%: cara penyiapan tidak tersedia. Pilih cara penyiapan lain.', prod.name; end if;
      has_prep := true;
    end if;

    -- A contract price valid on the delivery date replaces the wholesale price and the account discount.
    cprice := null;
    if seg = 'business' then
      select c.price into cprice from contract_prices c
       where c.account_id = acc.id and c.variant_id = var.id and c.starts_on <= d and (c.ends_on is null or c.ends_on >= d)
       order by c.starts_on desc limit 1;
    end if;
    price := case when seg = 'business'
                  then coalesce(cprice, round(var.price_business * (1 - coalesce(acc.discount_pct, 0) / 100)))
                  else var.price_retail end
             + case when has_prep then prep.surcharge else 0 end;

    if var.stock_qty is not null then
      update variants set stock_qty = stock_qty - q where id = var.id;
    end if;

    insert into order_items (order_id, product_id, variant_id, category_id, product_name, variant_label, unit, storage_class,
      is_catch_weight, qty_ordered, unit_price, prep_option_id, prep_label, prep_surcharge, unit_cost, line_total_est, stock_reserved)
    values (oid, prod.id, var.id, prod.category_id, prod.name, var.label, var.unit, prod.storage_class,
      prod.is_catch_weight, q, price,
      case when has_prep then prep.id end, case when has_prep then prep.label end, case when has_prep then prep.surcharge else 0 end,
      var.cost, round(price * q), var.stock_qty is not null);

    v_subtotal := v_subtotal + round(price * q);
    has_catch := has_catch or prod.is_catch_weight;
    items_count := items_count + 1;
  end loop;

  -- paid in advance means the total is known now: weighed products are ordered separately (tempo is billed later anyway)
  if n_camp = 1 and has_catch and pm <> 'terms' then
    raise exception 'Pre-order dibayar di muka, sehingga tidak dapat digabung dengan produk yang ditimbang. Pesan produk tersebut secara terpisah.';
  end if;

  min_order := case when seg = 'business' then s.min_order_business else s.min_order_retail end;
  if v_subtotal < min_order and p_batch_id is null then raise exception 'Pesanan belum mencapai minimal pesanan Rp%.', replace(to_char(min_order, 'FM999,999,999'), ',', '.'); end if;

  threshold := case when seg = 'business' then s.free_delivery_business else s.free_delivery_retail end;
  v_fee := case when v_subtotal >= threshold then 0 else area.fee end;

  -- promo
  if coalesce(trim(p->>'promo_code'), '') <> '' then
    select * into promo from promos where upper(code) = upper(trim(p->>'promo_code')) for update;
    if not found then raise exception 'Kode promo tidak ditemukan. Periksa lagi kodenya.'; end if;
    if not promo.is_active then raise exception 'Kode promo sudah tidak berlaku.'; end if;
    if promo.segment <> 'all' and promo.segment <> seg then raise exception 'Kode promo tidak berlaku untuk akun ini.'; end if;
    if promo.starts_at is not null and now() < promo.starts_at then raise exception 'Promo ini belum dimulai.'; end if;
    if promo.ends_at is not null and now() > promo.ends_at then raise exception 'Promo ini sudah berakhir.'; end if;
    if promo.quota is not null and promo.used_count >= promo.quota then raise exception 'Kuota promo sudah habis.'; end if;
    if v_subtotal < promo.min_spend then raise exception 'Promo ini berlaku untuk pesanan minimal Rp%.', replace(to_char(promo.min_spend, 'FM999,999,999'), ',', '.'); end if;
    if promo.first_order_only and exists (select 1 from orders o2 where o2.phone = v_phone and o2.status <> 'cancelled' and o2.id <> oid) then
      raise exception 'Promo ini khusus untuk pesanan pertama.';
    end if;
    if promo.type = 'percent' then v_discount := round(v_subtotal * promo.value / 100);
    elsif promo.type = 'fixed' then v_discount := least(promo.value, v_subtotal);
    else v_fee := 0; end if;
    update promos set used_count = used_count + 1 where id = promo.id;
    has_promo := true;
  end if;

  v_total := greatest(0, v_subtotal - v_discount + v_fee);

  -- Tempo: refused while an invoice is past due beyond the grace days, or when this order would pass the credit limit.
  -- The account row is locked so two orders placed at once cannot both slip under the limit.
  if pm = 'terms' then
    perform 1 from business_accounts where id = acc.id for update;
    select * into ex from account_exposure(acc.id, oid);
    if ex.oldest_due is not null and ex.oldest_due < jnow::date - coalesce(s.terms_grace_days, 3) then
      raise exception 'Pembayaran tempo belum dapat dipakai. Tagihan % yang jatuh tempo % belum lunas. Lunasi tagihan itu atau pilih metode pembayaran lain.',
        ex.oldest_code, to_char(ex.oldest_due, 'DD/MM/YYYY');
    end if;
    if acc.credit_limit is not null and ex.outstanding - ex.credit + v_total > acc.credit_limit then
      raise exception 'Pesanan ini melebihi batas kredit tempo akun Anda (sisa Rp%). Pilih metode pembayaran lain atau hubungi kami.',
        replace(to_char(greatest(0, acc.credit_limit - (ex.outstanding - ex.credit)), 'FM999,999,999,990'), ',', '.');
    end if;
  end if;

  update orders
     set subtotal_est = v_subtotal, discount = v_discount, delivery_fee = v_fee, total_est = v_total,
         subtotal_final = case when has_catch then null else v_subtotal end,
         total_final = case when has_catch then null else v_total end,
         has_catch_weight = has_catch,
         promo_code = case when has_promo then promo.code end,
         promo_type = case when has_promo then promo.type end,
         promo_value = case when has_promo then promo.value end,
         -- households paying by transfer/QRIS a total known now: pay within the window, and before the delivery day starts
         pay_by = case when seg = 'retail' and pm in ('transfer', 'qris') and not has_catch and coalesce(s.payment_window_minutes, 0) > 0
                       then least(now() + make_interval(mins => s.payment_window_minutes), (d::timestamp) at time zone 'Asia/Jakarta') end,
         due_date = case when pm = 'terms' then d + case acc.payment_terms when 'days3' then 3 else 7 end end,
         gift_batch_id = p_batch_id
   where id = oid;
  -- credit the restaurant already has (an overpayment) settles a tempo order whose total is known
  if pm = 'terms' and not has_catch then perform allocate_account_credit(acc.id); end if;

  return oid;
end $$;

-- A corporate gift batch: the batch row and one gift order per recipient, in one transaction. Any order that fails
-- (stock, slot full, credit limit, a bad address) fails the whole batch with that order's message and its row number.
-- p_batch: { account_id, sender_name, variant_id, prep_option_id, payment_method, client_ref, created_by }
-- p_orders: array of place_order inputs (gift fields included); a retry with the same client_ref returns the batch.
create or replace function place_gift_batch(p_batch jsonb, p_orders jsonb)
returns text
language plpgsql security definer set search_path = public as $$
declare
  bid text;
  v_ref text := nullif(trim(coalesce(p_batch->>'client_ref', '')), '');
  n int := jsonb_array_length(coalesce(p_orders, '[]'::jsonb));
  i int := 0;
  o jsonb;
  oid text;
  v_code text;
begin
  if v_ref is null or length(v_ref) > 64 then raise exception 'Permintaan tidak valid. Muat ulang halaman, lalu coba lagi.'; end if;
  perform pg_advisory_xact_lock(hashtext('gb:' || v_ref));
  select id into bid from gift_batches where client_ref = v_ref;
  if bid is not null then return bid; end if;
  if n < 1 or n > 300 then raise exception 'Satu kiriman hadiah berisi 1 sampai 300 penerima.'; end if;
  if p_batch->>'payment_method' not in ('terms', 'transfer') then raise exception 'Kiriman hadiah dibayar dengan tempo atau transfer.'; end if;
  loop
    v_code := 'GB-' || to_char(jakarta_now(), 'YYMMDD') || '-' || upper(substr(md5(random()::text), 1, 4));
    exit when not exists (select 1 from gift_batches where code = v_code);
  end loop;
  insert into gift_batches (code, account_id, sender_name, variant_id, prep_option_id, payment_method, recipients, client_ref, created_by)
  values (v_code, p_batch->>'account_id', trim(p_batch->>'sender_name'), p_batch->>'variant_id', nullif(p_batch->>'prep_option_id', ''),
          p_batch->>'payment_method', n, v_ref, coalesce(p_batch->>'created_by', ''))
  returning id into bid;
  for o in select * from jsonb_array_elements(p_orders) loop
    i := i + 1;
    begin
      oid := place_order(o || jsonb_build_object('client_ref', v_ref || ':' || i, 'is_gift', 'true', 'wa_opt_in', 'false'), p_batch->>'account_id', bid);
    exception when others then
      raise exception 'Penerima baris %: %', i, sqlerrm;
    end;
  end loop;
  update gift_batches set total_est = (select coalesce(sum(total_est), 0) from orders where gift_batch_id = bid) where id = bid;
  return bid;
end $$;

-- ---------- weighing and re-pricing ----------
create or replace function weigh_order(p_order_id text, p_items jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
  it jsonb;
  w numeric;
  v_subtotal numeric;
  v_fee numeric;
  disc numeric;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status in ('cancelled', 'completed') then raise exception 'Pesanan yang sudah selesai atau dibatalkan tidak dapat ditimbang ulang.'; end if;
  if o.payment_status = 'paid' then raise exception 'Pesanan sudah lunas. Batalkan status lunas terlebih dahulu bila perlu menimbang ulang.'; end if;
  if o.payment_status = 'awaiting_confirmation' then raise exception 'Pelanggan sudah melaporkan pembayaran untuk tagihan ini. Periksa dananya dulu: tandai lunas, atau ubah ke belum dibayar sebelum menimbang ulang.'; end if;

  for it in select * from jsonb_array_elements(p_items) loop
    begin w := (it->>'qty_final')::numeric; exception when others then w := null; end;
    if w is null or w = 'NaN'::numeric or w < 0 or w > 500 then raise exception 'Berat tidak valid. Isi berat dalam kg, misalnya 1,25.'; end if;
    update order_items
       set qty_final = w, line_total_final = round(unit_price * w)
     where id = it->>'item_id' and order_id = p_order_id and is_catch_weight;
    if not found then raise exception 'Baris pesanan tidak ditemukan.'; end if;
  end loop;

  -- every weighed line must have a weight before the order counts as weighed
  if exists (select 1 from order_items where order_id = p_order_id and is_catch_weight and qty_final is null) then
    raise exception 'Isi berat semua produk yang ditimbang.';
  end if;
  -- non-weighed lines are final as ordered
  update order_items set qty_final = qty_ordered, line_total_final = line_total_est
   where order_id = p_order_id and not is_catch_weight;

  select coalesce(sum(line_total_final), 0) into v_subtotal from order_items where order_id = p_order_id;
  -- Re-price with the terms agreed at order time: the delivery fee can only go down (a waived fee is never added
  -- because the fish weighed lighter), and the promo uses the type and value saved on the order.
  v_fee := o.delivery_fee;
  disc := 0;
  if o.promo_type = 'percent' then disc := round(v_subtotal * o.promo_value / 100);
  elsif o.promo_type = 'fixed' then disc := least(o.promo_value, v_subtotal);
  elsif o.promo_type = 'free_delivery' then v_fee := 0;
  elsif o.promo_code is not null then disc := least(o.discount, v_subtotal); -- orders placed before promo terms were saved
  end if;

  update orders
     set subtotal_final = v_subtotal,
         discount = disc,
         delivery_fee = v_fee,
         total_final = greatest(0, v_subtotal - disc + v_fee),
         weighed_at = now(),
         history = history || jsonb_build_object('status', 'weighed', 'at', now())
   where id = p_order_id;
  -- a QR code issued for the previous amount must not be paid any more
  update payments set status = 'cancelled' where order_id = p_order_id and status = 'pending';
  -- a tempo invoice now has its final amount: apply any credit, or release what a lighter weight no longer needs
  if o.payment_method = 'terms' and o.account_id is not null then perform allocate_account_credit(o.account_id); end if;
end $$;

-- Fill in each order line's lot when its product has exactly one lot for the delivery date (called when the order
-- leaves or is delivered, so a lot logged later cannot change what the invoice says).
create or replace function freeze_order_lots(p_order_id text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update order_items i set lot_code = x.lot_code
    from (select oi.id, min(p.lot_code) as lot_code
            from order_items oi join orders o on o.id = oi.order_id
            join purchases p on p.product_id = oi.product_id and p.unit = oi.unit and p.delivery_date = o.delivery_date and p.kind = 'purchase' and p.lot_code is not null
           where oi.order_id = p_order_id and oi.lot_code is null
           group by oi.id having count(*) = 1) x
   where i.id = x.id;
end $$;

-- ---------- status changes ----------
-- Orders move forward only: new → confirmed → packing → delivering → completed (steps may be skipped).
-- Cancelling is allowed until dispatch; it returns stock and promo usage, and money already received becomes refund_due.
create or replace function set_order_status(p_order_id text, p_status text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype; it order_items%rowtype; v_alloc numeric;
  flow text[] := array['new','confirmed','packing','delivering','completed'];
begin
  if p_status not in ('new','confirmed','packing','delivering','completed','cancelled') then raise exception 'Status tidak valid.'; end if;
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status = 'cancelled' then raise exception 'Pesanan ini sudah dibatalkan.'; end if;
  if p_status = o.status then return; end if;
  if p_status = 'cancelled' then
    if o.status in ('delivering', 'completed') then raise exception 'Pesanan yang sudah dikirim tidak dapat dibatalkan. Catat retur atau pengembalian dana di catatan internal.'; end if;
    for it in select * from order_items where order_id = p_order_id loop
      if it.stock_reserved then
        update variants set stock_qty = stock_qty + it.qty_ordered where id = it.variant_id and stock_qty is not null;
      end if;
    end loop;
    if o.promo_code is not null then update promos set used_count = greatest(0, used_count - 1) where code = o.promo_code; end if;
    update orders set payment_status = case when o.payment_status in ('paid', 'awaiting_confirmation') then 'refund_due' else 'void' end where id = p_order_id;
    update payments set status = 'cancelled' where order_id = p_order_id and status = 'pending';
    -- a tempo invoice settled from the restaurant's payments: the money goes back to its credit, nothing to refund
    if o.payment_method = 'terms' then
      select coalesce(sum(amount), 0) into v_alloc from payment_allocations where order_id = p_order_id;
      if v_alloc > 0 then
        delete from payment_allocations where order_id = p_order_id;
        if v_alloc >= coalesce(o.total_final, o.total_est) or o.payment_status not in ('paid', 'awaiting_confirmation') then
          update orders set payment_status = 'void' where id = p_order_id;
        end if;
      end if;
    end if;
  elsif array_position(flow, p_status) < array_position(flow, o.status) then
    raise exception 'Status pesanan tidak dapat dimundurkan.';
  elsif p_status in ('delivering', 'completed') and o.has_catch_weight and o.total_final is null then
    raise exception 'Timbang pesanan ini terlebih dahulu.';
  end if;
  update orders
     set status = p_status,
         history = history || jsonb_strip_nulls(jsonb_build_object('status', p_status, 'at', now(), 'note', p_note))
   where id = p_order_id;
  if p_status = 'cancelled' and o.payment_method = 'terms' and o.account_id is not null then perform allocate_account_credit(o.account_id); end if;
  if p_status in ('delivering', 'completed') then perform freeze_order_lots(p_order_id); end if;
end $$;

create or replace function set_payment_status(p_order_id text, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare o orders%rowtype;
begin
  if p_status not in ('unpaid','awaiting_confirmation','paid','refund_due','void') then raise exception 'Status pembayaran tidak valid.'; end if;
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status = 'cancelled' and not (o.payment_status = 'refund_due' and p_status = 'void') then
    raise exception 'Pesanan dibatalkan: status pembayaran hanya dapat diubah dari "perlu pengembalian dana" menjadi "dibatalkan" setelah dana dikembalikan.';
  end if;
  if p_status = 'paid' and o.has_catch_weight and o.total_final is null then
    raise exception 'Timbang pesanan terlebih dahulu sebelum menandai lunas, agar jumlah yang dibayar sesuai tagihan akhir.';
  end if;
  -- a tempo invoice marked unpaid again gives its share of the restaurant's payments back to the account's credit
  if o.payment_method = 'terms' and o.payment_status = 'paid' and p_status in ('unpaid', 'awaiting_confirmation') then
    delete from payment_allocations where order_id = p_order_id;
  end if;
  update orders
     set payment_status = p_status,
         -- once a payment is recorded the order is never cancelled automatically, even if the status is later corrected
         pay_by = case when p_status in ('paid', 'awaiting_confirmation') then null else pay_by end,
         history = case when p_status = 'paid' then history || jsonb_build_object('status', 'paid', 'at', now()) else history end
   where id = p_order_id;
end $$;

-- Customer: "I have paid" (only moves unpaid → awaiting confirmation; the owner confirms against the bank app).
create or replace function customer_confirm_payment(p_code text, p_phone text)
returns text
language plpgsql security definer set search_path = public as $$
declare oid text;
begin
  select id into oid from orders where upper(code) = upper(trim(p_code)) and phone = normalize_phone(p_phone);
  if oid is null then raise exception 'Pesanan tidak ditemukan. Periksa kode pesanan dan nomor WhatsApp Anda.'; end if;
  -- only once the final amount is known (weighed orders are paid on the final invoice)
  update orders set payment_status = 'awaiting_confirmation', pay_by = null where id = oid and payment_status = 'unpaid' and total_final is not null and status <> 'cancelled';
  return oid;
end $$;

-- Cancel household orders that were not paid by their pay_by time: stock, slot and promo use are released.
-- Safe to call often (checkout, back-office, cron, pg_cron); returns the number of orders cancelled.
create or replace function expire_unpaid_orders()
returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from orders
            where pay_by < now() and payment_status = 'unpaid' and status in ('new', 'confirmed')
              and not exists (select 1 from payments p where p.order_id = orders.id and p.status = 'pending' and p.expires_at > now())
            order by pay_by
            for update skip locked loop
    perform set_order_status(r.id, 'cancelled', 'Dibatalkan otomatis: pembayaran belum diterima sampai batas waktu.');
    n := n + 1;
  end loop;
  insert into job_runs (job, last_at, result) values ('expire_unpaid', now(), n || ' dibatalkan')
    on conflict (job) do update set last_at = excluded.last_at, result = excluded.result;
  return n;
end $$;

-- Record a gateway result the server has already verified with the gateway (signature + status API).
-- Returns: 'paid' (order marked paid), 'mismatch' (amount differs: left for the owner to check), 'late' (order was
-- cancelled: refund due), 'duplicate' (order was already paid: refund the extra payment), 'updated' or 'noop'.
create or replace function record_gateway_payment(p_payment_id text, p_status text, p_amount numeric, p_raw jsonb)
returns text
language plpgsql security definer set search_path = public as $$
declare pay payments%rowtype; o orders%rowtype; fmt text; oid text; aid text; v_tag text; v_amt numeric;
begin
  if p_status is null or p_status not in ('pending', 'paid', 'expired', 'failed', 'cancelled') then raise exception 'Status pembayaran gateway tidak valid.'; end if;
  select order_id, account_id, case when method = 'va' then '[VA]' else '[QRIS]' end into oid, aid, v_tag from payments where id = p_payment_id;
  if oid is null and aid is null then raise exception 'Pembayaran tidak ditemukan.'; end if;

  -- a restaurant paying its open invoices from the statement: the money becomes an account payment, matched oldest first
  if aid is not null then
    perform 1 from business_accounts where id = aid for update;
    select * into pay from payments where id = p_payment_id for update;
    if pay.status = 'paid' or p_status = 'pending' then return 'noop'; end if;
    if p_status <> 'paid' then
      update payments set status = p_status, raw = p_raw where id = p_payment_id and status = 'pending';
      return 'updated';
    end if;
    v_amt := round(coalesce(p_amount, pay.amount));
    update payments set status = 'paid', paid_at = now(), amount_paid = v_amt, raw = p_raw where id = p_payment_id;
    insert into account_payments (id, account_id, amount, paid_on, method, reference, note)
    values (new_id('ap'), aid, v_amt, jakarta_now()::date, pay.method, p_payment_id, case when pay.method = 'va' then 'Virtual account ' || upper(coalesce(pay.va_bank, '')) || ' otomatis' else 'QRIS otomatis' end);
    perform allocate_account_credit(aid);
    return 'paid';
  end if;

  -- lock order before payment, the same order as cancel and weighing use, so they cannot deadlock
  select * into o from orders where id = oid for update;
  select * into pay from payments where id = p_payment_id for update;
  if pay.status = 'paid' or p_status = 'pending' then return 'noop'; end if;
  if p_status <> 'paid' then
    update payments set status = p_status, raw = p_raw where id = p_payment_id and status = 'pending';
    return 'updated';
  end if;

  update payments set status = 'paid', paid_at = now(), amount_paid = p_amount, raw = p_raw where id = p_payment_id;
  fmt := coalesce('Rp' || replace(to_char(p_amount, 'FM999,999,999'), ',', '.'), 'nominal tidak diketahui');
  if o.status = 'cancelled' then
    update orders set payment_status = 'refund_due',
           internal_note = trim(both E'\n' from internal_note || E'\n' || v_tag || ' ' || fmt || ' diterima (' || p_payment_id || ') setelah pesanan dibatalkan. Kembalikan dana ke pelanggan.')
     where id = o.id;
    return 'late';
  elsif o.payment_status = 'paid' then
    update orders set internal_note = trim(both E'\n' from internal_note || E'\n' || v_tag || ' Pembayaran ganda ' || fmt || ' (' || p_payment_id || '). Kembalikan kelebihan dana.') where id = o.id;
    return 'duplicate';
  elsif o.total_final is null or p_amount is null or p_amount <> o.total_final then
    update orders set payment_status = 'awaiting_confirmation', pay_by = null,
           internal_note = trim(both E'\n' from internal_note || E'\n' || v_tag || ' Diterima ' || fmt || ', tagihan ' || coalesce('Rp' || replace(to_char(o.total_final, 'FM999,999,999'), ',', '.'), 'belum final') || '. Periksa selisih sebelum menandai lunas.')
     where id = o.id;
    return 'mismatch';
  end if;
  update orders set payment_status = 'paid', pay_by = null,
         history = history || jsonb_build_object('status', 'paid', 'at', now(), 'note', case when pay.method = 'va' then 'Virtual account otomatis' else 'QRIS otomatis' end)
   where id = o.id;
  return 'paid';
end $$;

-- ---------- refunds ----------
-- Record money given back. Refunds on an order never add up to more than was received for it (or its total when it
-- was marked paid by hand). An order waiting for a refund ("refund_due") is closed ("void") by the first refund.
create or replace function record_refund(p_order_id text, p_amount numeric, p_on date, p_method text, p_reference text, p_proof text, p_note text, p_claim_id text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare o orders%rowtype; v_id text := new_id('rf'); v_received numeric; v_done numeric;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount) then raise exception 'Jumlah pengembalian tidak valid.'; end if;
  if p_on is null or p_on > jakarta_now()::date or p_on < jakarta_now()::date - 366 then raise exception 'Tanggal pengembalian tidak valid.'; end if;
  if p_method is null or p_method not in ('transfer','cash','qris','va','other') then raise exception 'Cara pengembalian tidak valid.'; end if;
  if p_proof is not null and (length(p_proof) > 800000 or p_proof !~ '^data:image/(jpeg|png|webp);base64,') then raise exception 'Bukti pengembalian harus berupa foto.'; end if;
  if p_claim_id is not null and not exists (select 1 from claims where id = p_claim_id and order_id = p_order_id) then raise exception 'Laporan garansi tidak cocok dengan pesanan ini.'; end if;
  select coalesce(sum(amount_paid), 0) into v_received from payments where order_id = p_order_id and status = 'paid';
  if o.payment_status in ('paid', 'refund_due') or o.cod_collected is not null then
    v_received := greatest(v_received, coalesce(o.total_final, o.total_est), coalesce(o.cod_collected, 0));
  end if;
  select coalesce(sum(amount), 0) into v_done from refunds where order_id = p_order_id;
  if v_done + p_amount > v_received then
    raise exception 'Pengembalian melebihi dana yang diterima untuk pesanan ini (sisa Rp%).', replace(to_char(greatest(0, v_received - v_done), 'FM999,999,999,990'), ',', '.');
  end if;
  insert into refunds (id, order_id, claim_id, amount, refunded_on, method, reference, proof, note)
  values (v_id, p_order_id, p_claim_id, p_amount, p_on, p_method, left(trim(coalesce(p_reference, '')), 80), p_proof, left(trim(coalesce(p_note, '')), 300));
  if o.payment_status = 'refund_due' then
    update orders set payment_status = 'void',
           history = history || jsonb_build_object('status', 'refunded', 'at', now(), 'note', 'Dana dikembalikan ' || 'Rp' || replace(to_char(p_amount, 'FM999,999,999'), ',', '.'))
     where id = p_order_id;
  end if;
  return v_id;
end $$;

-- ---------- quotations ----------
-- Accept a quotation from its signed link: its lines become contract prices from the later of today and the start of
-- the price period. A prospect without an account gets one, pending the owner's approval (an existing account with
-- the same phone number is used instead). Returns the account id.
create or replace function accept_quote(p_id text, p_name text)
returns text
language plpgsql security definer set search_path = public as $$
declare q quotes%rowtype; aid text; v_phone text; line jsonb; v_from date; v_price numeric;
begin
  select * into q from quotes where id = p_id for update;
  if not found then raise exception 'Penawaran tidak ditemukan.'; end if;
  if q.status = 'accepted' then raise exception 'Penawaran ini sudah diterima.'; end if;
  if q.status <> 'sent' then raise exception 'Penawaran ini tidak berlaku lagi. Hubungi kami untuk penawaran baru.'; end if;
  if jakarta_now()::date > q.valid_until then raise exception 'Masa berlaku penawaran ini sudah lewat. Hubungi kami untuk penawaran baru.'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 80 then raise exception 'Tulis nama Anda (2–80 karakter).'; end if;
  if jsonb_array_length(q.lines) = 0 then raise exception 'Penawaran ini belum berisi produk. Hubungi kami.'; end if;

  aid := q.account_id;
  if aid is null then
    v_phone := normalize_phone(q.phone);
    if v_phone !~ '^62[0-9]{8,13}$' then raise exception 'Nomor WhatsApp pada penawaran tidak valid. Hubungi kami.'; end if;
    select id into aid from business_accounts where phone = v_phone;
    if aid is null then
      insert into business_accounts (business_name, contact_name, phone, address, business_type, notes, npwp, tax_name, tax_address)
      values (q.business_name, coalesce(nullif(trim(q.contact_name), ''), trim(p_name)), v_phone, q.address, q.business_type,
              'Dari penawaran ' || q.code || ', diterima oleh ' || trim(p_name), q.npwp, q.tax_name, q.tax_address)
      returning id into aid;
    end if;
  end if;
  update business_accounts set npwp = coalesce(npwp, q.npwp), tax_name = coalesce(tax_name, q.tax_name), tax_address = coalesce(tax_address, q.tax_address) where id = aid;

  v_from := greatest(q.price_from, jakarta_now()::date);
  for line in select value from jsonb_array_elements(q.lines) loop
    begin v_price := (line->>'price')::numeric; exception when others then v_price := null; end;
    if v_price is null or v_price <= 0 or not exists (select 1 from variants where id = line->>'variant_id') then
      raise exception 'Salah satu produk pada penawaran sudah tidak tersedia. Hubungi kami.';
    end if;
    insert into contract_prices (account_id, variant_id, price, starts_on, ends_on, note)
    values (aid, line->>'variant_id', round(v_price), v_from, q.price_to, 'Penawaran ' || q.code)
    on conflict (account_id, variant_id, starts_on) do update set price = excluded.price, ends_on = excluded.ends_on, note = excluded.note;
  end loop;

  update quotes set status = 'accepted', accepted_at = now(), accepted_name = trim(p_name), account_id = aid where id = p_id;
  return aid;
end $$;

-- ---------- delivery mode ----------
-- Proof of delivery: completes the order, records time, who received it and any cash collected on delivery.
-- Cash covering the final total marks a COD order paid.
create or replace function mark_delivered(p_order_id text, p_note text, p_cod numeric)
returns void
language plpgsql security definer set search_path = public as $$
declare o orders%rowtype; v_total numeric;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if o.status in ('cancelled', 'completed') then raise exception 'Pesanan ini sudah selesai atau dibatalkan.'; end if;
  if o.has_catch_weight and o.total_final is null then raise exception 'Timbang pesanan ini terlebih dahulu.'; end if;
  if p_cod is not null and (p_cod < 0 or p_cod > 100000000) then raise exception 'Jumlah uang tunai tidak valid.'; end if;
  v_total := coalesce(o.total_final, o.total_est);
  update orders
     set status = 'completed', delivered_at = now(),
         delivery_note = nullif(left(trim(coalesce(p_note, '')), 200), ''),
         cod_collected = case when p_cod is not null then p_cod else cod_collected end,
         payment_status = case when o.payment_method = 'cod' and p_cod is not null and p_cod >= v_total and o.payment_status <> 'paid' then 'paid' else payment_status end,
         pay_by = null,
         history = history
           || jsonb_strip_nulls(jsonb_build_object('status', 'completed', 'at', now(), 'note', 'Diterima' || coalesce(': ' || nullif(left(trim(coalesce(p_note, '')), 200), ''), '')))
           || case when o.payment_method = 'cod' and p_cod is not null and p_cod >= v_total and o.payment_status <> 'paid'
                   then jsonb_build_array(jsonb_build_object('status', 'paid', 'at', now(), 'note', 'Tunai saat diantar')) else '[]'::jsonb end
   where id = p_order_id;
  perform freeze_order_lots(p_order_id);
end $$;

-- ---------- freshness-guarantee claims ----------
-- The customer (order code + phone) reports a problem within p_window_hours after delivery.
create or replace function create_claim(p_code text, p_phone text, p_items jsonb, p_reason text, p_note text, p_photos jsonb, p_window_hours numeric)
returns text
language plpgsql security definer set search_path = public as $$
declare o orders%rowtype; cid text; n int;
begin
  select * into o from orders where code = upper(trim(p_code)) and phone = normalize_phone(p_phone) for update;
  if not found then raise exception 'Pesanan tidak ditemukan. Periksa kode pesanan dan nomor WhatsApp Anda.'; end if;
  if o.status <> 'completed' or o.delivered_at is null then raise exception 'Laporan dapat dikirim setelah pesanan diterima.'; end if;
  if now() > o.delivered_at + make_interval(secs => p_window_hours * 3600) then
    raise exception 'Batas waktu laporan sudah lewat. Hubungi kami melalui WhatsApp.';
  end if;
  if p_reason is null or p_reason not in ('not_fresh','wrong_item','short_weight','damaged','missing','other') then raise exception 'Pilih alasan laporan.'; end if;
  if jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Pilih produk yang bermasalah.'; end if;
  if jsonb_typeof(coalesce(p_photos, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) > 3 or length(coalesce(p_photos, '[]'::jsonb)::text) > 2400000 then
    raise exception 'Maksimal 3 foto per laporan.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e where not exists (select 1 from order_items oi where oi.order_id = o.id and oi.id = e->>'item_id')) then
    raise exception 'Produk tidak ada di pesanan ini.';
  end if;
  select count(*) into n from claims where order_id = o.id;
  if n >= 3 then raise exception 'Laporan untuk pesanan ini sudah kami terima. Hubungi kami melalui WhatsApp.'; end if;
  insert into claims (order_id, items, reason, note, photos)
  values (o.id, p_items, p_reason, left(coalesce(p_note, ''), 500), coalesce(p_photos, '[]'::jsonb))
  returning id into cid;
  return cid;
end $$;

create or replace function resolve_claim(p_id text, p_status text, p_note text, p_refund numeric)
returns text
language plpgsql security definer set search_path = public as $$
declare c claims%rowtype;
begin
  if p_status not in ('replace','refund','declined') then raise exception 'Keputusan tidak valid.'; end if;
  select * into c from claims where id = p_id for update;
  if not found then raise exception 'Laporan tidak ditemukan.'; end if;
  if c.status <> 'open' then raise exception 'Laporan ini sudah diputuskan.'; end if;
  if p_status = 'refund' and (p_refund is null or p_refund <= 0) then raise exception 'Isi jumlah pengembalian dana.'; end if;
  if p_status = 'declined' and coalesce(trim(p_note), '') = '' then raise exception 'Tulis alasan penolakan untuk pelanggan.'; end if;
  update claims set status = p_status, resolution_note = left(coalesce(p_note, ''), 500),
         refund_amount = case when p_status = 'refund' then p_refund end, resolved_at = now()
   where id = p_id;
  update orders set internal_note = trim(both E'\n' from internal_note || E'\n' || '[Garansi] ' ||
         case p_status when 'replace' then 'Diganti pada pengiriman berikutnya' when 'refund' then 'Dana dikembalikan Rp' || replace(to_char(p_refund, 'FM999,999,999'), ',', '.') else 'Ditolak' end ||
         coalesce(': ' || nullif(trim(p_note), ''), ''))
   where id = c.order_id;
  return c.order_id;
end $$;

-- ---------- restaurant receivables (functions) ----------
-- What a restaurant owes on tempo: open invoices (orders not yet delivered count at their estimate), unapplied
-- credit (payments not yet matched to an invoice), and the oldest invoice still open with its due date.
create or replace function account_exposure(p_account_id text, p_exclude text default null)
returns table (outstanding numeric, credit numeric, oldest_code text, oldest_due date)
language sql stable security definer set search_path = public as $$
  with inv as (
    select o.code, o.due_date,
           coalesce(o.total_final, o.total_est) - coalesce((select sum(a.amount) from payment_allocations a where a.order_id = o.id), 0) as remaining
      from orders o
     where o.account_id = p_account_id and o.payment_method = 'terms' and o.status <> 'cancelled'
       and o.payment_status in ('unpaid', 'awaiting_confirmation') and o.id is distinct from p_exclude
  ), oldest as (
    select code, due_date from inv where remaining > 0 and due_date is not null order by due_date, code limit 1
  )
  select coalesce((select sum(greatest(remaining, 0)) from inv), 0),
         coalesce((select sum(amount) from account_payments where account_id = p_account_id), 0)
           - coalesce((select sum(a.amount) from payment_allocations a join account_payments ap on ap.id = a.payment_id where ap.account_id = p_account_id), 0),
         (select code from oldest), (select due_date from oldest);
$$;

-- Match a restaurant's payments to its tempo invoices: oldest due invoice first, oldest payment first. Only invoices
-- with a final amount are settled. Money matched to a cancelled order, or more than a re-weighed invoice needs, goes
-- back to the account's credit. Safe to call any time; every change to payments or tempo invoices calls it.
create or replace function allocate_account_credit(p_account_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r record; x record; inv record; pay record;
  excess numeric; need numeric; take numeric;
begin
  perform 1 from business_accounts where id = p_account_id for update;
  delete from payment_allocations a using orders o
   where a.order_id = o.id and o.account_id = p_account_id and o.status = 'cancelled';
  for r in select o.id, coalesce(o.total_final, o.total_est) as amt, sum(a.amount) as al
             from orders o join payment_allocations a on a.order_id = o.id
            where o.account_id = p_account_id
            group by o.id having sum(a.amount) > coalesce(o.total_final, o.total_est) loop
    excess := r.al - r.amt;
    for x in select * from payment_allocations where order_id = r.id order by created_at desc, id desc loop
      exit when excess <= 0;
      if x.amount <= excess then
        delete from payment_allocations where id = x.id; excess := excess - x.amount;
      else
        update payment_allocations set amount = amount - excess where id = x.id; excess := 0;
      end if;
    end loop;
  end loop;
  for inv in select o.id, o.total_final as amt, coalesce((select sum(amount) from payment_allocations where order_id = o.id), 0) as al
               from orders o
              where o.account_id = p_account_id and o.payment_method = 'terms' and o.status <> 'cancelled'
                and o.payment_status in ('unpaid', 'awaiting_confirmation') and o.total_final is not null
              order by o.due_date nulls last, o.delivery_date, o.created_at, o.id loop
    need := inv.amt - inv.al;
    while need > 0 loop
      select ap.id, ap.amount - coalesce((select sum(amount) from payment_allocations where payment_id = ap.id), 0) as rem into pay
        from account_payments ap
       where ap.account_id = p_account_id
         and ap.amount > coalesce((select sum(amount) from payment_allocations where payment_id = ap.id), 0)
       order by ap.paid_on, ap.created_at, ap.id limit 1;
      exit when not found;
      take := least(need, pay.rem);
      insert into payment_allocations (payment_id, order_id, amount) values (pay.id, inv.id, take);
      need := need - take;
    end loop;
    if need <= 0 then
      update orders set payment_status = 'paid', pay_by = null,
             history = history || jsonb_build_object('status', 'paid', 'at', now(), 'note', 'Dari pembayaran tempo')
       where id = inv.id;
    end if;
  end loop;
end $$;

create or replace function record_account_payment(p_account_id text, p_amount numeric, p_paid_on date, p_method text, p_reference text, p_note text)
returns text
language plpgsql security definer set search_path = public as $$
declare v_id text := new_id('ap');
begin
  if not exists (select 1 from business_accounts where id = p_account_id) then raise exception 'Akun tidak ditemukan.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 or p_amount <> round(p_amount) then raise exception 'Jumlah pembayaran tidak valid.'; end if;
  if p_paid_on is null or p_paid_on > jakarta_now()::date or p_paid_on < jakarta_now()::date - 366 then raise exception 'Tanggal pembayaran tidak valid.'; end if;
  if p_method is null or p_method not in ('transfer','cash','qris','giro','va','other') then raise exception 'Cara pembayaran tidak valid.'; end if;
  insert into account_payments (id, account_id, amount, paid_on, method, reference, note)
  values (v_id, p_account_id, p_amount, p_paid_on, p_method, left(trim(coalesce(p_reference, '')), 80), left(trim(coalesce(p_note, '')), 200));
  perform allocate_account_credit(p_account_id);
  return v_id;
end $$;

-- Remove a payment recorded by mistake: invoices it settled become unpaid again unless other payments still cover them.
create or replace function delete_account_payment(p_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_account text; r record;
begin
  select account_id into v_account from account_payments where id = p_id;
  if v_account is null then raise exception 'Pembayaran tidak ditemukan.'; end if;
  perform 1 from business_accounts where id = v_account for update;
  for r in select distinct order_id from payment_allocations where payment_id = p_id loop
    update orders
       set payment_status = 'unpaid',
           history = history || jsonb_build_object('status', 'unpaid', 'at', now(), 'note', 'Pembayaran tempo dihapus')
     where id = r.order_id and payment_status = 'paid'
       and coalesce(total_final, total_est) > coalesce((select sum(amount) from payment_allocations where order_id = r.order_id and payment_id <> p_id), 0);
  end loop;
  delete from account_payments where id = p_id;
  perform allocate_account_credit(v_account);
end $$;

-- ---------- ratings after delivery ----------
-- The customer (order code + phone) rates a delivered order once, within p_window_days of delivery: 1-5 stars
-- overall, an optional comment, and optionally stars per item (stored per product, for the product page).
create or replace function create_rating(p_code text, p_phone text, p_stars int, p_comment text, p_items jsonb, p_window_days int)
returns text
language plpgsql security definer set search_path = public as $$
declare o orders%rowtype; rid text; delivered timestamptz;
begin
  select * into o from orders where code = upper(trim(p_code)) and phone = normalize_phone(p_phone) for update;
  if not found then raise exception 'Pesanan tidak ditemukan. Periksa kode pesanan dan nomor WhatsApp Anda.'; end if;
  if o.status <> 'completed' then raise exception 'Penilaian dapat diberikan setelah pesanan diterima.'; end if;
  delivered := coalesce(o.delivered_at, ((o.delivery_date::timestamp + interval '12 hours') at time zone 'Asia/Jakarta'));
  if now() > delivered + make_interval(days => p_window_days) then raise exception 'Batas waktu penilaian untuk pesanan ini sudah lewat.'; end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 then raise exception 'Pilih 1 sampai 5 bintang.'; end if;
  if exists (select 1 from ratings where order_id = o.id) then raise exception 'Pesanan ini sudah Anda nilai. Terima kasih.'; end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'Penilaian tidak valid.'; end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
     where not exists (select 1 from order_items oi where oi.order_id = o.id and oi.id = e->>'item_id')
        or coalesce(e->>'stars', '') !~ '^[1-5]$'
  ) then raise exception 'Penilaian produk tidak valid.'; end if;
  insert into ratings (order_id, stars, comment) values (o.id, p_stars, left(trim(coalesce(p_comment, '')), 500)) returning id into rid;
  -- two sizes of the same product in one order count as one rating for that product
  insert into rating_items (rating_id, product_id, stars)
  select rid, oi.product_id, round(avg((e->>'stars')::int))::int
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    join order_items oi on oi.order_id = o.id and oi.id = e->>'item_id'
   group by oi.product_id;
  return rid;
end $$;

-- Average stars and number of ratings per product.
create or replace function product_rating_summary()
returns table (product_id text, average numeric, n int)
language sql stable security definer set search_path = public as $$
  select ri.product_id, round(avg(ri.stars)::numeric, 2), count(*)::int from rating_items ri group by ri.product_id;
$$;

-- Count one funnel step for today (Jakarta date). Called by the server only, for steps it has validated.
create or replace function track_event(p_event text, p_product text default '')
returns void
language sql security definer set search_path = public as $$
  insert into funnel_daily (day, event, product_id, n) values (jakarta_now()::date, p_event, left(coalesce(p_product, ''), 60), 1)
  on conflict (day, event, product_id) do update set n = funnel_daily.n + 1;
$$;

-- Sliding-window rate limit: true (and the hit is counted) while under p_max hits in the last p_window_seconds.
create or replace function hit_rate_limit(p_key text, p_window_seconds int, p_max int)
returns boolean
language plpgsql security definer set search_path = public as $$
declare used int;
begin
  perform pg_advisory_xact_lock(hashtext('rl:' || p_key));
  select count(*) into used from rate_hits where key = p_key and at > now() - make_interval(secs => p_window_seconds);
  if used >= p_max then return false; end if;
  insert into rate_hits (key) values (p_key);
  if random() < 0.02 then delete from rate_hits where at < now() - interval '1 day'; end if;
  return true;
end $$;

-- Record an application error; returns how many times this fingerprint has occurred (1 = new, alert worthy).
create or replace function log_error(p_source text, p_message text, p_path text, p_digest text, p_detail text)
returns int
language plpgsql security definer set search_path = public as $$
declare fp text := md5(coalesce(p_source, '') || '|' || left(coalesce(p_message, ''), 300) || '|' || coalesce(p_path, '')); c int;
begin
  insert into error_events (fingerprint, source, message, path, digest, detail)
  values (fp, left(coalesce(p_source, 'server'), 20), left(coalesce(p_message, ''), 1000), left(coalesce(p_path, ''), 300), left(p_digest, 100), left(p_detail, 4000))
  on conflict (fingerprint) do update
    set count = case when error_events.resolved then 1 else error_events.count + 1 end,
        last_at = now(), resolved = false, digest = excluded.digest, detail = excluded.detail,
        first_at = case when error_events.resolved then now() else error_events.first_at end
  returning count into c;
  return c;
end $$;

-- ---------- business accounts ----------
create or replace function apply_account(p jsonb)
returns text
language plpgsql security definer set search_path = public as $$
declare v_phone text; aid text;
begin
  if coalesce(trim(p->>'business_name'), '') = '' or coalesce(trim(p->>'contact_name'), '') = '' then
    raise exception 'Nama usaha dan nama kontak wajib diisi.';
  end if;
  v_phone := normalize_phone(p->>'phone');
  if v_phone !~ '^62[0-9]{8,13}$' then raise exception 'Nomor WhatsApp tidak valid. Periksa lagi nomor Anda.'; end if;
  if exists (select 1 from business_accounts where business_accounts.phone = v_phone) then
    raise exception 'Nomor ini sudah terdaftar. Hubungi kami melalui WhatsApp untuk mendapatkan kode akses.';
  end if;
  -- NPWP is optional: 15 digits (old format) or 16 (the NIK-based number), punctuation ignored
  if coalesce(p->>'npwp', '') <> '' and regexp_replace(p->>'npwp', '[^0-9]', '', 'g') !~ '^[0-9]{15,16}$' then
    raise exception 'NPWP harus 15 atau 16 angka.';
  end if;
  insert into business_accounts (business_name, contact_name, phone, address, area_id, business_type, notes, npwp, tax_name, tax_address)
  values (trim(p->>'business_name'), trim(p->>'contact_name'), v_phone, coalesce(trim(p->>'address'), ''),
          nullif(p->>'area_id', ''), coalesce(p->>'business_type', ''), coalesce(trim(p->>'notes'), ''),
          nullif(regexp_replace(coalesce(p->>'npwp', ''), '[^0-9]', '', 'g'), ''), nullif(trim(coalesce(p->>'tax_name', '')), ''), nullif(trim(coalesce(p->>'tax_address', '')), ''))
  returning id into aid;
  return aid;
end $$;

create or replace function approve_account(p_id text, p_discount numeric, p_terms text, p_cod boolean, p_slot text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update business_accounts
     set status = 'approved',
         discount_pct = coalesce(p_discount, 0),
         payment_terms = p_terms,
         allow_cod = p_cod,
         preferred_slot_id = coalesce(p_slot, preferred_slot_id),
         approved_at = coalesce(approved_at, now()),
         access_code = coalesce(access_code, random_code(6))
   where id = p_id;
  if not found then raise exception 'Akun tidak ditemukan.'; end if;
end $$;

create or replace function regenerate_access_code(p_id text)
returns text
language plpgsql security definer set search_path = public as $$
declare c text := random_code(6);
begin
  update business_accounts set access_code = c where id = p_id;
  if not found then raise exception 'Akun tidak ditemukan.'; end if;
  delete from business_sessions where account_id = p_id;
  return c;
end $$;

create or replace function business_login(p_phone text, p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare aid text; tok text; v_phone text := normalize_phone(p_phone);
begin
  perform pg_advisory_xact_lock(hashtext('bl:' || v_phone)); -- concurrent tries are counted one by one
  select id into aid from business_accounts
   where phone = v_phone and status = 'approved'
     and access_code is not null and upper(access_code) = upper(trim(p_code));
  if aid is null then
    -- Wrong codes: after 5 in 15 minutes every further wrong try is refused with a lockout message. The right code
    -- still works, so nobody can lock a restaurant out; guessing a 6-character code is also capped per device by the app.
    if (select count(*) from login_attempts where phone = v_phone and at > now() - interval '15 minutes') >= 5 then
      raise exception 'Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit atau hubungi kami melalui WhatsApp.';
    end if;
    insert into login_attempts (phone) values (v_phone);
    if random() < 0.05 then delete from login_attempts where at < now() - interval '1 day'; end if;
    return null;
  end if;
  delete from login_attempts where phone = v_phone;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into business_sessions (token, account_id, expires_at) values (tok, aid, now() + interval '90 days');
  delete from business_sessions where expires_at < now();
  return tok;
end $$;

-- ---------- household customer login (one-time code by WhatsApp) ----------
-- A new code replaces the previous one; at most one per minute per phone (more limits in the app).
create or replace function customer_request_code(p_phone text, p_code_hash text)
returns text
language plpgsql security definer set search_path = public as $$
declare v_phone text := normalize_phone(p_phone);
begin
  if v_phone !~ '^62[0-9]{8,13}$' then raise exception 'Nomor WhatsApp tidak valid. Periksa lagi nomor Anda.'; end if;
  if exists (select 1 from login_codes where phone = v_phone and created_at > now() - interval '60 seconds') then
    raise exception 'Kode baru saja kami kirim. Tunggu satu menit sebelum meminta kode baru.';
  end if;
  insert into login_codes (phone, code_hash, expires_at, attempts, created_at)
  values (v_phone, p_code_hash, now() + interval '10 minutes', 0, now())
  on conflict (phone) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, created_at = now(),
    attempts = case when login_codes.created_at > now() - interval '15 minutes' then login_codes.attempts else 0 end;
  delete from login_codes where expires_at < now() - interval '1 day';
  return v_phone;
end $$;

-- Check a code. Returns 'ok:<customer id>' (session created), or 'wrong', 'expired', 'locked' (5 wrong tries).
-- Wrong tries are counted (no exception, so the count is kept).
create or replace function customer_login(p_phone text, p_code_hash text, p_token_hash text)
returns text
language plpgsql security definer set search_path = public as $$
declare v_phone text := normalize_phone(p_phone); c login_codes%rowtype; cid text;
begin
  select * into c from login_codes where phone = v_phone for update;
  if not found or c.expires_at < now() then return 'expired'; end if;
  if c.attempts >= 5 then return 'locked'; end if;
  if c.code_hash <> p_code_hash then
    update login_codes set attempts = attempts + 1 where phone = v_phone;
    return case when c.attempts + 1 >= 5 then 'locked' else 'wrong' end;
  end if;
  delete from login_codes where phone = v_phone;
  insert into customers (phone, last_login_at) values (v_phone, now())
    on conflict (phone) do update set last_login_at = now()
  returning id into cid;
  insert into customer_sessions (token_hash, customer_id, expires_at) values (p_token_hash, cid, now() + interval '90 days');
  delete from customer_sessions where expires_at < now();
  return 'ok:' || cid;
end $$;

-- ---------- staff sign-in ----------
-- A code is stored only for an active staff member's number; for any other number nothing is stored and the caller
-- answers the same way, so the form does not reveal who is on the team.
create or replace function staff_request_code(p_phone text, p_code_hash text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_phone text := normalize_phone(p_phone);
begin
  if v_phone !~ '^62[0-9]{8,13}$' then raise exception 'Nomor WhatsApp tidak valid. Periksa lagi nomor Anda.'; end if;
  if not exists (select 1 from staff where phone = v_phone and active) then return false; end if;
  if exists (select 1 from staff_login_codes where phone = v_phone and created_at > now() - interval '60 seconds') then
    raise exception 'Kode baru saja kami kirim. Tunggu satu menit sebelum meminta kode baru.';
  end if;
  insert into staff_login_codes (phone, code_hash, expires_at, attempts, created_at)
  values (v_phone, p_code_hash, now() + interval '10 minutes', 0, now())
  on conflict (phone) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, created_at = now(),
    attempts = case when staff_login_codes.created_at > now() - interval '15 minutes' then staff_login_codes.attempts else 0 end;
  delete from staff_login_codes where expires_at < now() - interval '1 day';
  return true;
end $$;

-- Returns 'ok:<staff id>' (12-hour session created), or 'wrong', 'expired', 'locked' (5 wrong tries).
create or replace function staff_login(p_phone text, p_code_hash text, p_token_hash text)
returns text
language plpgsql security definer set search_path = public as $$
declare v_phone text := normalize_phone(p_phone); c staff_login_codes%rowtype; sid text;
begin
  select * into c from staff_login_codes where phone = v_phone for update;
  if not found or c.expires_at < now() then return 'expired'; end if;
  if c.attempts >= 5 then return 'locked'; end if;
  if c.code_hash <> p_code_hash then
    update staff_login_codes set attempts = attempts + 1 where phone = v_phone;
    return case when c.attempts + 1 >= 5 then 'locked' else 'wrong' end;
  end if;
  delete from staff_login_codes where phone = v_phone;
  select id into sid from staff where phone = v_phone and active;
  if sid is null then return 'expired'; end if;
  update staff set last_login_at = now() where id = sid;
  insert into staff_sessions (token_hash, staff_id, expires_at) values (p_token_hash, sid, now() + interval '12 hours');
  delete from staff_sessions where expires_at < now();
  return 'ok:' || sid;
end $$;

-- ---------- reporting ----------
create or replace function daily_summary(p_date date)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  sales numeric := 0; cost numeric := 0; product_sales numeric := 0; non_sea numeric := 0; unpaid numeric := 0;
  to_weigh int := 0; n_total int := 0; n_retail int := 0; n_business int := 0;
  by_status jsonb;
begin
  select coalesce(sum(coalesce(total_final, total_est)), 0),
         coalesce(sum(coalesce(subtotal_final, subtotal_est) - discount), 0),
         coalesce(sum(case when payment_status not in ('paid', 'void') then coalesce(total_final, total_est) else 0 end), 0),
         count(*) filter (where has_catch_weight and weighed_at is null),
         count(*), count(*) filter (where segment = 'retail'), count(*) filter (where segment = 'business')
    into sales, product_sales, unpaid, to_weigh, n_total, n_retail, n_business
    from orders where delivery_date = p_date and status <> 'cancelled';

  select coalesce(sum(oi.unit_cost * coalesce(oi.qty_final, oi.qty_ordered)), 0),
         coalesce(sum(case when not c.is_seafood then coalesce(oi.line_total_final, oi.line_total_est) else 0 end), 0)
    into cost, non_sea
    from order_items oi
    join orders o on o.id = oi.order_id
    left join categories c on c.id = oi.category_id
   where o.delivery_date = p_date and o.status <> 'cancelled';

  select jsonb_object_agg(st, cnt) into by_status
    from (select s as st, count(o.id) as cnt
            from unnest(array['new','confirmed','packing','delivering','completed','cancelled']) s
            left join orders o on o.status = s and o.delivery_date = p_date
           group by s) x;

  return jsonb_build_object(
    'date', p_date, 'orders_total', n_total, 'orders_retail', n_retail, 'orders_business', n_business,
    'sales', sales, 'est_cost', cost, 'est_gross_profit', product_sales - cost,
    'margin_pct', case when product_sales > 0 then (product_sales - cost) / product_sales * 100 else 0 end,
    'non_seafood_share_pct', case when product_sales > 0 then non_sea / product_sales * 100 else 0 end,
    'unpaid_amount', unpaid, 'to_weigh', to_weigh, 'by_status', by_status);
end $$;

create or replace function buying_list(p_date date)
returns table (product_id text, product_name text, scientific_name text, variant_label text, unit text, storage_class text,
               qty numeric, qty_with_buffer numeric, order_count bigint, prep_notes text[])
language sql security definer set search_path = public as $$
  with s as (select catch_weight_buffer_pct from settings where id = 1)
  select oi.product_id, oi.product_name, p.scientific_name, oi.variant_label, oi.unit, oi.storage_class,
         sum(oi.qty_ordered) as qty,
         case when bool_or(oi.is_catch_weight)
              then ceil(sum(oi.qty_ordered) * (1 + (select catch_weight_buffer_pct from s) / 100) * 2) / 2
              else sum(oi.qty_ordered) end as qty_with_buffer,
         count(distinct oi.order_id) as order_count,
         array_remove(array_agg(case when oi.prep_label is not null then o.customer_name || ': ' || oi.prep_label || ' ' || oi.qty_ordered || ' ' || oi.unit end), null) as prep_notes
    from order_items oi
    join orders o on o.id = oi.order_id
    left join products p on p.id = oi.product_id
   where o.delivery_date = p_date and o.status <> 'cancelled'
   group by oi.product_id, oi.product_name, p.scientific_name, oi.variant_label, oi.unit, oi.storage_class
   order by case oi.storage_class when 'chilled' then 0 when 'frozen' then 1 else 2 end, oi.product_name;
$$;

create or replace function sales_report(p_from date, p_to date)
returns table (date date, orders bigint, sales numeric, gross_profit numeric, non_seafood_sales numeric)
language sql security definer set search_path = public as $$
  -- per-order totals first (no division drift), per-item margin second; promo discounts reduce gross profit
  with o as (
    select id, delivery_date, coalesce(total_final, total_est) as total, discount
      from orders where status <> 'cancelled' and delivery_date between p_from and p_to
  ), items as (
    select oi.order_id,
           sum(coalesce(oi.line_total_final, oi.line_total_est) - oi.unit_cost * coalesce(oi.qty_final, oi.qty_ordered)) as margin,
           sum(case when not coalesce(c.is_seafood, true) then coalesce(oi.line_total_final, oi.line_total_est) else 0 end) as non_sea
      from order_items oi left join categories c on c.id = oi.category_id
     where oi.order_id in (select id from o)
     group by oi.order_id
  )
  select o.delivery_date, count(*), sum(o.total), sum(coalesce(items.margin, 0) - o.discount), sum(coalesce(items.non_sea, 0))
    from o left join items on items.order_id = o.id
   group by o.delivery_date
   order by o.delivery_date;
$$;

-- Lock the functions down: only the service role (server) may call them. Every function in the public schema is
-- covered (except trigger functions and is_admin(), which the row-level security policies call), so a function added
-- later cannot be left callable with the public anon key by forgetting a list. Supabase grants EXECUTE to anon and
-- authenticated by default on new functions; re-running this file (after every migration) takes it back.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public', f.sig);
    if f.proname = 'is_admin' then continue; end if;
    begin
      execute format('revoke all on function %s from anon, authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    exception when undefined_object then
      -- roles anon/authenticated/service_role do not exist outside Supabase (e.g. a plain PostgreSQL test database)
      null;
    end;
  end loop;
  begin
    execute 'grant execute on function is_admin() to authenticated, service_role';
  exception when undefined_object then null;
  end;
end $$;

-- Table access for the server. The shop reads and writes every table with the service role (the secret key, server
-- only), which bypasses row-level security but still needs table privileges. Supabase used to grant these to new
-- tables automatically; projects created with "Grant API access to new tables automatically" switched off do not, so
-- they are granted here (re-running this file after a migration covers new tables). anon and authenticated get
-- nothing extra: every table has row-level security and only the admin policy.
do $$
begin
  execute 'grant usage on schema public to service_role';
  execute 'grant select, insert, update, delete on all tables in schema public to service_role';
  execute 'grant usage, select on all sequences in schema public to service_role';
exception when undefined_object then
  null; -- no service_role outside Supabase (e.g. a plain PostgreSQL test database)
end $$;

-- 4. New catalogue rows only (from seed.sql)
insert into campaigns (id, slug, name, name_en, intro, intro_en, image_url, opens_on, order_by, deliver_from, deliver_to, is_active) values
  ('cm_imlek', 'ikan-imlek', 'Ikan Imlek', 'Chinese New Year Fish', 'Pesan bandeng besar dan kerapu utuh untuk makan malam Imlek. Kami memilih setiap ekor di lelang dan tambak sesuai jumlah pesanan, lalu menyianginya. Ikan kami antar dingin sehari sebelum Imlek. Stoknya terbatas, dan pesanan dibayar di muka.', 'Order a large milkfish or a whole grouper for the Chinese New Year reunion dinner. We choose each fish to the number of orders, gut it and deliver it cold the day before the New Year. Quantities are limited and paid in advance.', null, '2027-01-11', '2027-02-01', '2027-02-04', '2027-02-05', false)
on conflict (id) do nothing;

insert into products (id, slug, category_id, name, name_en, scientific_name, aliases, description, description_en, origin, origin_en, storage_class, storage_note, storage_note_en, is_catch_weight, available_today, is_active, is_featured, image_url, icon, sort, curated, campaign_id) values
  ('p_imlek_bandeng', 'bandeng-imlek', 'c_paket', 'Bandeng Imlek, Ekor Besar', 'Chinese New Year Milkfish, Large', 'Chanos chanos', array['bandeng imlek','imlek','sincia','chinese new year','bandeng besar']::text[], 'Bandeng besar 1–1,5 kg/ekor untuk makan malam Imlek, sudah disiangi. Kami memilihnya satu per satu dan mengantarnya dingin sehari sebelum Imlek. Harga tetap per ekor, bayar di muka.', 'A large milkfish for the Chinese New Year reunion dinner, 1–1.5 kg each, gutted and cleaned. Chosen one by one and delivered cold the day before the New Year. Fixed price per fish, paid in advance.', 'Tambak Lampung dan Jawa Barat, dipilih sesuai pesanan', 'Lampung and West Java ponds, chosen to order', 'chilled', 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.', 'Keep at 0–4 °C; cook within 24 hours or freeze.', false, true, true, false, null, 'fish', 56, false, 'cm_imlek'),
  ('p_imlek_kerapu', 'kerapu-utuh-imlek', 'c_paket', 'Kerapu Utuh untuk Dikukus', 'Whole Grouper for Steaming', 'Epinephelus coioides', array['kerapu imlek','imlek','ikan kukus','steamed fish','grouper']::text[], 'Kerapu utuh 700–900 g, sudah disiangi dan siap dikukus untuk Imlek. Harga tetap per ekor, bayar di muka. Diantar dingin sehari sebelum Imlek.', 'Whole grouper, 700–900 g, gutted and ready to steam for Chinese New Year. Fixed price per fish, paid in advance, delivered cold the day before.', 'Tambak Lampung dan Kepulauan Seribu, melalui Muara Baru', 'Lampung and Seribu Islands farms via Muara Baru', 'chilled', 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.', 'Keep at 0–4 °C; cook within 24 hours or freeze.', false, true, true, false, null, 'fish', 57, false, 'cm_imlek')
on conflict (id) do nothing;

insert into variants (id, product_id, label, label_en, unit, min_qty, step_qty, price_retail, price_business, cost, stock_qty, business_only, is_active, sort) values
  ('v_imlek_bandeng', 'p_imlek_bandeng', '1 ekor, 1–1,5 kg, disiangi', '1 ekor, 1–1,5 kg, disiangi', 'pcs', 1, 1, 95000, 95000, 68000, 80, false, true, 1),
  ('v_imlek_kerapu', 'p_imlek_kerapu', '1 ekor, 700–900 g, disiangi', '1 ekor, 700–900 g, disiangi', 'pcs', 1, 1, 149000, 149000, 108000, 40, false, true, 1)
on conflict (id) do nothing;

insert into prep_options (id, product_id, label, label_en, surcharge, note, note_en, sort) values
  ('pp_kakap_porsi', 'p_kakap', 'Fillet porsi', 'Portioned fillet', 25000, 'Hasil daging ±40%. Harga dihitung per kg ikan utuh. Berat per porsi mengikuti kartu spesifikasi Anda atau catatan pesanan.', 'Yield ±40%; price per kg of whole fish. Portion weight from your spec card or the order note', 4),
  ('pp_kerapu_porsi', 'p_kerapu', 'Fillet porsi', 'Portioned fillet', 25000, 'Hasil daging ±40%. Harga dihitung per kg ikan utuh. Berat per porsi mengikuti kartu spesifikasi Anda atau catatan pesanan.', 'Yield ±40%; price per kg of whole fish. Portion weight from your spec card or the order note', 2),
  ('pp_kputih_porsi', 'p_kakap_putih', 'Fillet porsi', 'Portioned fillet', 25000, 'Hasil daging ±40%. Harga dihitung per kg ikan utuh. Berat per porsi mengikuti kartu spesifikasi Anda atau catatan pesanan.', 'Yield ±40%; price per kg of whole fish. Portion weight from your spec card or the order note', 4)
on conflict (id) do nothing;

-- 5. Migration 026: rewritten Indonesian catalogue text (only where it is still the starter text)
-- Indonesian copy refresh (December 2026): catalogue text rewritten in natural Indonesian (docs/gaya-bahasa.md).
-- Generated by scripts/gen-copy-migration.mts. Each update applies only while the live text still equals the old
-- starter text, so products, labels and campaigns the owner has edited in the back-office are left as they are.
-- Run once in the Supabase SQL editor; safe to run more than once.

update categories set description = 'Kami beli di lelang subuh di Muara Baru, dengan jenis dan ukuran yang tertulis jelas.' where id = 'c_ikan' and description is not distinct from 'Dipilih dari lelang Muara Baru sebelum subuh, dengan jenis dan ukuran yang jelas.';
update categories set description = 'Udang vaname dan windu dengan isi per kg yang jelas, ditambah cumi, sotong, kepiting bakau, dan kerang hijau. Kami bersihkan sesuai pesanan.' where id = 'c_udang' and description is not distinct from 'Udang vaname dan windu dengan ukuran yang jelas, cumi, sotong, kepiting bakau, dan kerang hijau, siap dibersihkan sesuai pesanan.';
update categories set description = 'Fillet dan potongan beku untuk persediaan freezer, tanpa risiko basi.' where id = 'c_beku' and description is not distinct from 'Fillet dan potongan beku untuk persediaan di freezer, tanpa risiko basi.';
update categories set description = 'Ayam dari rumah potong bersertifikat halal, tersedia beku. Ayam segar khusus untuk akun bisnis.' where id = 'c_ayam' and description is not distinct from 'Ayam dari rumah potong bersertifikat halal, tersedia beku, serta segar khusus untuk akun bisnis.';
update categories set description = 'Telur ayam negeri, ayam kampung, bebek, dan puyuh. Tersedia per rak, atau per peti untuk restoran.' where id = 'c_telur' and description is not distinct from 'Telur ayam negeri, ayam kampung, bebek, dan puyuh; per rak, atau per peti untuk kebutuhan restoran.';
update categories set description = 'Kebutuhan dapur yang rutin Anda beli setiap minggu, diantar bersama pesanan Anda yang lain.' where id = 'c_bumbu' and description is not distinct from 'Kebutuhan dapur yang rutin Anda beli setiap minggu, dikirim dalam pengiriman yang sama.';
update campaigns set intro = 'Pesan paket bakar dan udang jumbo untuk malam pergantian tahun. Kami membelinya di lelang subuh sesuai jumlah pesanan, lalu mengantarnya dingin pada 30 atau 31 Desember. Stoknya terbatas, dan pesanan dibayar di muka.' where id = 'cm_tahun_baru' and intro is not distinct from 'Pesan paket bakar dan udang jumbo untuk malam pergantian tahun. Kami membelinya di lelang subuh sesuai jumlah pesanan dan mengantarnya dingin pada 30 atau 31 Desember. Jumlahnya terbatas dan dibayar di muka.';
update campaigns set intro = 'Kirim hampers seafood beku kepada rekan kerja, klien, dan keluarga. Perusahaan dapat mengirim ke puluhan sampai ratusan alamat sekaligus dari akun bisnis. Setiap penerima mendapat kartu ucapan, dan semuanya masuk dalam satu tagihan.' where id = 'cm_lebaran' and intro is not distinct from 'Kirim hampers seafood beku kepada rekan kerja, klien dan keluarga. Perusahaan dapat mengirim ke puluhan sampai ratusan alamat sekaligus dari akun bisnis, dengan kartu ucapan untuk setiap penerima dan satu tagihan.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_kakap' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_kakap' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Kerapu budidaya dengan pasokan stabil. Banyak dipakai restoran untuk ikan kukus utuh.' where id = 'p_kerapu' and description is not distinct from 'Kerapu budidaya dengan pasokan yang stabil. Pilihan utama restoran untuk hidangan ikan kukus.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_kerapu' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Ikan lauk harian yang kaya omega-3. Andalan dapur rumah makan Padang dan warung.' where id = 'p_kembung' and description is not distinct from 'Ikan harian yang kaya omega-3. Andalan dapur rumah makan Padang dan warung.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_kembung' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_kembung' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_tongkol' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_tongkol' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Bandeng tambak Lampung. Tersedia pilihan Cabut duri, praktis untuk makan keluarga.' where id = 'p_bandeng' and description is not distinct from 'Bandeng dari tambak Lampung, dengan pilihan cabut duri untuk santapan keluarga.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_bandeng' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Favorit restoran seafood untuk ikan bakar. Dagingnya manis dan tidak amis.' where id = 'p_baronang' and description is not distinct from 'Ikan bakar favorit restoran seafood. Dagingnya manis dan tidak amis.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_baronang' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_baronang' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_bawal' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_bawal' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Nila budidaya Jawa Barat dengan ukuran seragam. Dalam bentuk fillet, aman dan mudah disantap anak-anak.' where id = 'p_nila' and description is not distinct from 'Nila budidaya Jawa Barat dengan ukuran seragam. Setelah difillet, aman dan mudah disantap anak-anak.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_nila' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_kakap_putih' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_tenggiri_utuh' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_kuwe' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_kuwe' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_selar' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_selar' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Udang vaname tambak, dijual per kg. Angka ukurannya adalah isi per kg, yaitu jumlah ekor dalam 1 kg. Tidak direndam bahan penambah berat.' where id = 'p_udang' and description is not distinct from 'Udang vaname dari tambak. Angka ukuran menunjukkan jumlah ekor per kilogram. Tanpa perendaman penambah berat.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_udang' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Cumi segar dari lelang subuh. Bisa kami bersihkan dan potong cincin sesuai pesanan.' where id = 'p_cumi' and description is not distinct from 'Cumi segar dari lelang subuh, dapat dibersihkan dan dipotong cincin sesuai pesanan.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_cumi' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_cumi' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_windu' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Kepiting bakau dikirim hidup dengan capit terikat. Dagingnya manis, cocok untuk kepiting saus Padang, lada hitam, atau asam manis.' where id = 'p_kepiting' and description is not distinct from 'Kepiting bakau dikirim hidup, dengan capit diikat. Daging manis untuk kepiting saus Padang, lada hitam, atau asam manis.';
update products set storage_note = 'Dikirim hidup. Simpan di tempat yang sejuk dan lembap, lalu masak pada hari yang sama.' where id = 'p_kepiting' and storage_note is not distinct from 'Dikirim hidup. Simpan di tempat sejuk dan lembap, lalu masak pada hari yang sama.';
update products set origin = 'Lelang subuh di Muara Baru' where id = 'p_sotong' and origin is not distinct from 'Muara Baru, didaratkan menjelang subuh';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_sotong' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Udang kupas belah punggung, dibekukan per ekor (IQF) dan siap ditumis. Andalan persediaan freezer di rumah.' where id = 'p_udang_beku' and description is not distinct from 'Udang kupas belah punggung, dibekukan per ekor (IQF), siap ditumis. Andalan persediaan freezer di rumah.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_udang_beku' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_dori' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Tuna sirip kuning potongan saku, mutu sashimi. Bisa disajikan mentah bila dicairkan dengan benar.' where id = 'p_tuna' and description is not distinct from 'Tuna saku berkualitas sashimi, layak disajikan mentah setelah dicairkan dengan benar.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_tuna' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_salmon' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Steak tenggiri untuk dibakar atau digoreng. Cocok juga untuk bahan pempek dan otak-otak.' where id = 'p_tenggiri' and description is not distinct from 'Steak tenggiri untuk dibakar atau digoreng, juga cocok sebagai bahan pempek dan otak-otak.';
update products set origin = 'Lelang subuh di Muara Baru, dibekukan dalam 4 jam setelah dipilih' where id = 'p_tenggiri' and origin is not distinct from 'Muara Baru, dibekukan dalam 4 jam setelah dipilih';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_tenggiri' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Cumi yang sudah dibersihkan dan dipotong cincin, dibekukan per potong (IQF). Siap digoreng tepung atau ditumis.' where id = 'p_cumi_ring' and description is not distinct from 'Cumi yang sudah dibersihkan dan dipotong cincin, dibekukan cepat per potong. Siap digoreng tepung atau ditumis.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_cumi_ring' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set origin = 'Ikan dari lelang subuh di Muara Baru, dibekukan dalam 4 jam' where id = 'p_fillet_kakap' and origin is not distinct from 'Diolah dari lelang Muara Baru, dibekukan dalam 4 jam';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_fillet_kakap' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Sayap ayam dari rumah potong bersertifikat halal dan ber-NKV, dibekukan selagi segar.' where id = 'p_sayap' and description is not distinct from 'Sayap ayam dari rumah potong bersertifikat halal dan ber-NKV, dibekukan dalam kondisi segar.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_sayap' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_paha' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_dada' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Ayam broiler segar dari rumah potong bersertifikat halal, dipotong 8 atau 12. Khusus akun bisnis, dengan harga yang mengikuti acuan pasar mingguan.' where id = 'p_ayam_segar' and description is not distinct from 'Ayam broiler segar dari rumah potong bersertifikat halal, dipotong 8 atau 12. Khusus akun bisnis; harga mengikuti acuan pasar mingguan.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_ayam_utuh' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Paha ayam tanpa tulang, dengan kulit. Dagingnya empuk dan tidak mudah kering, cocok untuk ayam bakar, teriyaki, dan karaage.' where id = 'p_paha_fillet' and description is not distinct from 'Paha ayam tanpa tulang dengan kulit, juicy untuk ayam bakar, teriyaki, dan karaage.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_paha_fillet' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_nugget' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_sosis' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Bakso ikan kenyal untuk sup, tom yam, dan suki.' where id = 'p_bakso' and description is not distinct from 'Bakso ikan yang kenyal untuk sup, tom yam, dan suki.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_bakso' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Otak-otak tenggiri beku. Cukup dibakar atau dikukus selama 10 menit.' where id = 'p_otak' and description is not distinct from 'Otak-otak tenggiri beku, cukup dibakar atau dikukus selama 10 menit.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_otak' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_siomay' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_kentang' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan di tempat sejuk. Gunakan dalam 2 minggu.' where id = 'p_telur' and storage_note is not distinct from 'Simpan di tempat sejuk, gunakan dalam 2 minggu.';
update products set storage_note = 'Simpan di tempat sejuk. Gunakan dalam 2 minggu.' where id = 'p_telur_kampung' and storage_note is not distinct from 'Simpan di tempat sejuk, gunakan dalam 2 minggu.';
update products set storage_note = 'Simpan di tempat sejuk. Gunakan dalam 2 minggu.' where id = 'p_telur_bebek' and storage_note is not distinct from 'Simpan di tempat sejuk, gunakan dalam 2 minggu.';
update products set description = 'Minyak goreng sawit kemasan dari merek nasional.' where id = 'p_minyak' and description is not distinct from 'Minyak goreng sawit dalam kemasan, merek nasional.';
update products set description = 'Bawang putih yang sudah dikupas. Menghemat sekitar 30 menit kerja dapur setiap hari.' where id = 'p_bawang' and description is not distinct from 'Bawang putih kupas yang menghemat sekitar 30 menit pekerjaan dapur setiap hari.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Gunakan dalam 5 hari.' where id = 'p_bawang' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C; gunakan dalam 5 hari.';
update products set description = 'Tepung bumbu untuk ayam dan seafood goreng yang renyah.' where id = 'p_tepung' and description is not distinct from 'Tepung bumbu untuk ayam dan seafood goreng tepung yang renyah.';
update products set description = 'Garam laut kasar dari petambak garam Madura. Untuk ikan bakar, air garam perendam ikan, dan masakan sehari-hari.' where id = 'p_garam_laut' and description is not distinct from 'Garam laut kasar dari petambak garam Madura, untuk ikan bakar, garam rendaman ikan, dan masakan sehari-hari.';
update products set description = 'Jeruk nipis segar untuk menghilangkan bau amis. Peras di atas ikan bakar, atau campurkan ke sambal.' where id = 'p_jeruk_nipis' and description is not distinct from 'Jeruk nipis segar untuk menghilangkan aroma amis, perasan ikan bakar, dan sambal.';
update products set description = 'Udang kupas belah punggung 500 g, fillet dori 1 kg, nugget ayam 500 g, dan sayap ayam 1 kg. Cukup untuk lauk keluarga selama seminggu, dan Rp9.000 lebih hemat daripada membeli satuan.' where id = 'p_box_keluarga' and description is not distinct from 'Udang kupas belah punggung 500 g, fillet dori 1 kg, nugget ayam 500 g, dan sayap ayam 1 kg. Persediaan protein keluarga untuk seminggu, Rp9.000 lebih hemat daripada membeli satuan.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_box_keluarga' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Fillet salmon 2 × 200 g, tuna saku 250 g, dan udang kupas belah punggung 500 g. Cukup untuk dua makan malam istimewa dan satu tumisan cepat. Rp21.000 lebih hemat daripada membeli satuan.' where id = 'p_box_seafood' and description is not distinct from 'Fillet salmon 2 × 200 g, tuna saku 250 g, dan udang kupas belah punggung 500 g. Cukup untuk dua makan malam istimewa dan satu tumisan cepat, Rp21.000 lebih hemat daripada membeli satuan.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_box_seafood' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set description = 'Setiap minggu kami memilih sendiri isinya di lelang subuh di Muara Baru: dua sampai empat jenis ikan dan seafood yang sedang bagus minggu itu, sudah disiangi dan siap masak. Isi minggu ini tertulis di halaman ini. Paling cocok dipesan sebagai kotak mingguan.' where id = 'p_box_pilihan' and description is not distinct from 'Isinya kami pilih sendiri di lelang Muara Baru setiap minggu: dua sampai empat jenis ikan dan seafood yang paling bagus minggu itu, disiangi dan siap masak. Isi minggu ini tertulis di halaman ini; paling cocok dijadikan kotak mingguan.';
update products set origin = 'Lelang subuh di Muara Baru, dipilih setiap minggu' where id = 'p_box_pilihan' and origin is not distinct from 'Lelang Muara Baru, dipilih setiap minggu';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_box_pilihan' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Untuk bakar-bakar malam tahun baru: ikan utuh (kakap merah atau baronang) yang sudah disiangi dan dibelah, udang windu besar, cumi, sambal, dan bumbu oles. Kami membeli isinya di lelang subuh sesuai jumlah pesanan, menjelang tanggal kirim.' where id = 'p_ty_bakar' and description is not distinct from 'Untuk bakar-bakar malam tahun baru: ikan utuh (kakap merah atau baronang) yang sudah disiangi dan dibelah, udang windu besar, dan cumi, lengkap dengan sambal dan bumbu oles. Kami membelinya di lelang subuh sesuai jumlah pesanan, menjelang tanggal kirim.';
update products set origin = 'Lelang subuh di Muara Baru, dibeli sesuai pesanan' where id = 'p_ty_bakar' and origin is not distinct from 'Lelang Muara Baru, dibeli sesuai pesanan';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_ty_bakar' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Udang windu jumbo isi 10–15 ekor/kg, utuh dengan kepala dan kulit. Siap dibakar atau dimasak saus mentega. Harga tetap per kemasan 1 kg.' where id = 'p_ty_udang' and description is not distinct from 'Udang windu ukuran jumbo, 10–15 ekor per kg, dengan kepala dan kulit, siap dibakar atau dibuat udang saus mentega. Harga tetap per kemasan 1 kg.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_ty_udang' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update products set description = 'Hampers beku untuk rekan kerja, klien, dan keluarga: fillet salmon, udang windu besar, dan sambal bawang dalam kotak berinsulasi, lengkap dengan kartu ucapan. Kami antar beku langsung ke setiap penerima di Jakarta dan Tangerang.' where id = 'p_hadiah_lebaran' and description is not distinct from 'Hampers beku untuk rekan kerja, klien dan keluarga: fillet salmon, udang windu besar dan sambal bawang, dikemas dalam kotak berinsulasi dengan kartu ucapan. Diantar beku langsung ke setiap penerima di Jakarta dan Tangerang.';
update products set storage_note = 'Simpan pada suhu −18 °C. Cairkan di rak bawah kulkas, jangan pada suhu ruang.' where id = 'p_hadiah_lebaran' and storage_note is not distinct from 'Simpan pada suhu −18 °C. Cairkan di bagian bawah kulkas, bukan pada suhu ruang.';
update products set storage_note = 'Simpan pada suhu 0–4 °C. Masak dalam 24 jam, atau segera bekukan.' where id = 'p_paket_bakar' and storage_note is not distinct from 'Simpan pada suhu 0–4 °C, lalu masak dalam 24 jam atau segera bekukan.';
update prep_options set note = 'Hasil daging ±45%. Harga dihitung per kg ikan utuh.' where id = 'pp_kakap_fillet' and note is not distinct from 'Hasil daging ±45%; harga dihitung per kg ikan utuh';
update prep_options set label = 'Potong steak' where id = 'pp_kakap_steak' and label is not distinct from 'Dipotong steak';
update prep_options set label = 'Disiangi (sisik dan isi perut dibuang)' where id = 'pp_kerapu_siangi' and label is not distinct from 'Disiangi';
update prep_options set label = 'Disiangi (sisik dan isi perut dibuang)' where id = 'pp_kembung_siangi' and label is not distinct from 'Disiangi';
update prep_options set label = 'Potong steak' where id = 'pp_tongkol_steak' and label is not distinct from 'Dipotong steak';
update prep_options set label = 'Disiangi (sisik dan isi perut dibuang)' where id = 'pp_bandeng_siangi' and label is not distinct from 'Disiangi';
update prep_options set note = 'Dikerjakan subuh, butuh 1–2 jam.' where id = 'pp_bandeng_duri' and note is not distinct from 'Dikerjakan subuh, memerlukan 1–2 jam';
update prep_options set label = 'Disiangi (sisik dan isi perut dibuang)' where id = 'pp_baronang_siangi' and label is not distinct from 'Disiangi';
update prep_options set label = 'Disiangi (sisik dan isi perut dibuang)' where id = 'pp_bawal_siangi' and label is not distinct from 'Disiangi';
update prep_options set label = 'Disiangi (sisik dan isi perut dibuang)' where id = 'pp_nila_siangi' and label is not distinct from 'Disiangi';
update prep_options set note = 'Hasil daging ±40%.' where id = 'pp_nila_fillet' and note is not distinct from 'Hasil daging ±40%';
update prep_options set note = 'Hasil daging ±45%. Harga dihitung per kg ikan utuh.' where id = 'pp_kputih_fillet' and note is not distinct from 'Hasil daging ±45%; harga dihitung per kg ikan utuh';
update prep_options set label = 'Potong steak' where id = 'pp_kputih_steak' and label is not distinct from 'Dipotong steak';
update prep_options set label = 'Potong steak' where id = 'pp_tutuh_steak' and label is not distinct from 'Dipotong steak';
update prep_options set note = 'Hasil daging ±55%.' where id = 'pp_tutuh_fillet' and note is not distinct from 'Hasil daging ±55%';
update prep_options set label = 'Potong steak' where id = 'pp_kuwe_steak' and label is not distinct from 'Dipotong steak';
update prep_options set label = 'Kupas' where id = 'pp_udang_kupas' and label is not distinct from 'Dikupas';
update prep_options set note = 'Ditimbang sebelum dikupas.' where id = 'pp_udang_kupas' and note is not distinct from 'Ditimbang sebelum dikupas';
update prep_options set label = 'Kupas, belah punggung' where id = 'pp_udang_pd' and label is not distinct from 'Dikupas dan dibelah punggung';
update prep_options set label = 'Kupas, ekor disisakan' where id = 'pp_windu_kupas' and label is not distinct from 'Dikupas, ekor disisakan';
update prep_options set note = 'Ditimbang sebelum dikupas.' where id = 'pp_windu_kupas' and note is not distinct from 'Ditimbang sebelum dikupas';
update prep_options set label = 'Belah untuk dibakar' where id = 'pp_windu_belah' and label is not distinct from 'Dibelah untuk dibakar';
update delivery_slots set label = 'Pagi (dapur usaha)' where id = 's_dapur' and label is not distinct from 'Pengiriman dapur';
update promos set description = 'Gratis ongkos kirim untuk pesanan mulai Rp200.000' where id = 'pr_ongkir' and description is not distinct from 'Gratis ongkos kirim untuk belanja mulai Rp200.000';

commit;

-- 6. Check: each column should equal the number at the end of its name (true for the last two).
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'settings' and column_name in ('nib', 'legal_address', 'closed_weekdays', 'price_band_buffer')) as settings_columns_4,
  (select count(*) from information_schema.columns where table_schema = 'public' and column_name in ('photo_url', 'photo_path') and table_name = 'order_items') as photo_columns_2,
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('account_specs', 'sourcing_requests')) as new_tables_2,
  (select count(*) from pg_policies where tablename in ('account_specs', 'sourcing_requests')) as new_table_policies_2,
  (select count(*) from prep_options where id in ('pp_kakap_porsi', 'pp_kerapu_porsi', 'pp_kputih_porsi')) as fillet_porsi_3,
  (select count(*) from products where id in ('p_imlek_bandeng', 'p_imlek_kerapu')) as imlek_products_2,
  (select bool_or(prosrc like '%drop_address%') from pg_proc where proname = 'place_order') as order_function_updated_true,
  (select count(*) = (select count(*) from backup_20261206.products) from products where id not in ('p_imlek_bandeng', 'p_imlek_kerapu')) as backup_matches_products_true;
