-- Market intelligence (December 2026, phase 1 of docs/market-intelligence.md): outside price series with their source,
-- date and kind, the observations in them, fishing ports for the map, links from products to outside commodities, and
-- a log of every collection run. Run once in the Supabase SQL editor on an existing project, then re-run
-- supabase/schema.sql (row-level security and the server role's access for the new tables). Safe to run more than once.

-- Assumed cost of trucking chicken or eggs from a nearby province to Jakarta (Rp/kg), used in the spread signal.
alter table settings add column if not exists intel_transport_per_kg numeric not null default 2000 check (intel_transport_per_kg >= 0);

-- A price or volume series as one source publishes it: one commodity, one level, one region, one rhythm.
create table if not exists intel_series (
  id text primary key,
  source_id text not null check (source_id in ('pipp','pihps','sp2kp','manual')),
  commodity_key text not null check (length(commodity_key) between 1 and 80),
  name text not null check (length(name) between 1 and 160),
  latin_name text,
  level text not null check (level in ('landing','auction','producer','wholesale','retail_modern','retail_traditional','consumer','landing_volume','landing_value')),
  region_kind text not null check (region_kind in ('national','province','port')),
  region_code text not null default '',
  region_name text not null default '',
  unit text not null,
  cadence text not null check (cadence in ('daily','weekly','monthly')),
  data_class text not null check (data_class in ('internal','official','observation','estimate','projection')),
  source_url text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists intel_series_commodity_idx on intel_series(source_id, commodity_key);

-- One value per series per date. as_of = the date the source says the value is for; fetched_at = when we collected it.
create table if not exists intel_observations (
  series_id text not null references intel_series(id) on delete cascade,
  as_of date not null,
  value numeric not null check (value >= 0),
  fetched_at timestamptz not null default now(),
  primary key (series_id, as_of)
);
create index if not exists intel_observations_date_idx on intel_observations(as_of);

-- Places for the map: fishing ports from PIPP now; auctions, markets and suppliers later.
create table if not exists intel_places (
  id text primary key,
  source_id text not null,
  external_id text not null,
  name text not null,
  kind text not null check (kind in ('port','auction','market','supplier')),
  port_class text,
  province text not null default '',
  regency text not null default '',
  lat numeric not null check (lat between -15 and 10),
  lng numeric not null check (lng between 90 and 145),
  area_code text,
  updated_at timestamptz not null default now(),
  unique (source_id, external_id)
);

-- Which outside commodity matches which product. Without a saved link the back-office suggests one from the
-- product's scientific name; saving makes it the owner's choice.
create table if not exists intel_product_links (
  product_id text not null references products(id) on delete cascade,
  source_id text not null check (source_id in ('pipp','pihps','sp2kp')),
  commodity_key text not null,
  label text not null default '',
  primary key (product_id, source_id, commodity_key)
);

-- One row per collection task per Jakarta day: what ran, what came back, and any error, for the Sources screen.
create table if not exists intel_fetch_log (
  task text not null,
  run_date date not null,
  source_id text not null,
  status text not null check (status in ('ok','empty','error')),
  rows int not null default 0,
  error text,
  at timestamptz not null default now(),
  attempts int not null default 1 check (attempts >= 1),
  primary key (task, run_date)
);
