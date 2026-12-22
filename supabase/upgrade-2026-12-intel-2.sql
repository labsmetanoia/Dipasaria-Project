-- One-paste upgrade for market intelligence, phase 2 (supplier directory, sea-temperature map layer, vessel
-- arrivals), December 2026. Run it after supabase/upgrade-2026-12-intel.sql.
-- Paste the whole file into Supabase → SQL Editor → New query, and click Run. It only ADDS two tables and widens one
-- list of allowed values; no existing row is changed, so no backup step is needed. It runs as one transaction (all or
-- nothing) and is safe to run more than once.
-- The last result row should read: new_tables_2 = 2, policies_2 = 2, server_access_2 = 2, arrivals_allowed_true = true.
-- To undo: drop table intel_suppliers, intel_layers;

begin;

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

do $$
declare t text;
begin
  foreach t in array array['intel_layers','intel_suppliers'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
    execute format('grant select, insert, update, delete on %I to service_role', t);
  end loop;
end $$;

commit;

select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('intel_layers','intel_suppliers')) as new_tables_2,
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'admin_all' and tablename in ('intel_layers','intel_suppliers')) as policies_2,
  (select count(*) from information_schema.role_table_grants where grantee = 'service_role' and privilege_type = 'INSERT' and table_name in ('intel_layers','intel_suppliers')) as server_access_2,
  (select pg_get_constraintdef(oid) like '%vessel_arrivals%' from pg_constraint where conname = 'intel_series_level_check') as arrivals_allowed_true;
