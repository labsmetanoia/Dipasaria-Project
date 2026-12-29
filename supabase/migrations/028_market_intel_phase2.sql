-- Market intelligence, phase 2 (December 2026): the supplier directory, a table for whole map layers (the latest
-- sea-surface-temperature grid), and vessel arrivals as a new kind of series. Run once in the Supabase SQL editor on
-- an existing project after 027, then re-run supabase/schema.sql. Safe to run more than once.

-- Vessel arrivals at the fishing ports (PIPP, monthly) join the levels a series can have.
alter table intel_series drop constraint if exists intel_series_level_check;
alter table intel_series add constraint intel_series_level_check check (level in ('landing','auction','producer','wholesale','retail_modern','retail_traditional','consumer','landing_volume','landing_value','vessel_arrivals'));

-- A map layer kept whole: one row per layer, replaced on each collection.
create table if not exists intel_layers (
  id text primary key,
  source_id text not null,
  as_of date not null,
  fetched_at timestamptz not null default now(),
  data jsonb not null
);

-- Supplier directory: current suppliers and prospects with what they supply, where they are and how to reach them.
create table if not exists intel_suppliers (
  id text primary key default new_id('sup'),
  name text not null check (length(trim(name)) between 2 and 80),
  kind text not null default 'lainnya' check (kind in ('pelabuhan','nelayan','tambak','pengolah','ayam','telur','distributor','lainnya')),
  status text not null default 'prospect' check (status in ('prospect','contacted','trial','active','dropped')),
  products text not null default '' check (length(products) <= 300),
  province text not null default '',
  regency text not null default '',
  address text not null default '' check (length(address) <= 300),
  lat numeric check (lat is null or lat between -15 and 10),
  lng numeric check (lng is null or lng between 90 and 145),
  contact_name text not null default '',
  phone text not null default '',
  website text not null default '',
  capacity text not null default '' check (length(capacity) <= 300),
  certifications text not null default '' check (length(certifications) <= 300),
  notes text not null default '' check (length(notes) <= 1000),
  origin text not null default 'manual' check (origin in ('manual','belanja','pipp')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists intel_suppliers_name_idx on intel_suppliers (lower(trim(name)));
