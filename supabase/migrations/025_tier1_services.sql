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
