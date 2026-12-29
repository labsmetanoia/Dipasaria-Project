-- One-paste upgrade for market intelligence, phase 3 (trade by HS code, reference prices set by regulation),
-- December 2026. Run it after supabase/upgrade-2026-12-intel-2.sql.
-- Paste the whole file into Supabase → SQL Editor → New query, and click Run. It only ADDS two tables and three rows in
-- one of them; no existing row is changed, so no backup step is needed. It runs as one transaction (all or nothing)
-- and is safe to run more than once (the three starting reference prices are added only while that table is empty).
-- The last result row should read: new_tables_3 = 2, policies_3 = 2, server_access_3 = 2, reference_prices = 3 (on a first run).
-- To undo: drop table intel_trade, intel_reference_prices;

begin;

-- Trade of Indonesia in one HS code with one partner (0 = world) in one year.
create table if not exists intel_trade (
  period text not null check (period ~ '^[0-9]{4}$'),
  flow text not null check (flow in ('X','M')),
  hs text not null check (hs ~ '^[0-9]{2,6}$'),
  partner_code int not null default 0,
  partner text not null default '',
  value_usd numeric not null check (value_usd >= 0),
  net_kg numeric check (net_kg is null or net_kg >= 0),
  fetched_at timestamptz not null default now(),
  primary key (period, flow, hs, partner_code)
);

-- Prices set by regulation, compared with the market price of one outside series.
create table if not exists intel_reference_prices (
  id text primary key default new_id('ref'),
  name text not null check (length(trim(name)) between 2 and 120),
  kind text not null check (kind in ('floor','ceiling')),
  value numeric not null check (value > 0),
  unit text not null default 'Rp/kg',
  source_id text not null,
  commodity_key text not null,
  level text not null,
  regulation text not null default '',
  source_url text not null default '',
  valid_from date,
  note text not null default '' check (length(note) <= 300),
  updated_at timestamptz not null default now()
);

-- Peraturan Badan Pangan Nasional No. 6 Tahun 2024 (in force since 20 June 2024): reference prices for chicken and eggs. The live-bird
-- producer price (Rp25,000/kg) is left out: no collected series measures live birds.
-- Added only while the table is empty; the owner can change or remove them in the back-office.
insert into intel_reference_prices (id, name, kind, value, source_id, commodity_key, level, regulation, source_url, valid_from, note)
select * from (values
  ('ref_telur_produsen', 'Telur ayam ras, harga acuan pembelian di produsen', 'floor', 26500, 'pihps', 'com_10', 'producer', 'Peraturan Badan Pangan Nasional No. 6 Tahun 2024', 'https://peraturan.bpk.go.id/Details/306587/peraturan-bapanas-no-6-tahun-2024', date '2024-06-20', ''),
  ('ref_telur_konsumen', 'Telur ayam ras, harga acuan penjualan di konsumen', 'ceiling', 30000, 'pihps', 'com_10', 'retail_traditional', 'Peraturan Badan Pangan Nasional No. 6 Tahun 2024', 'https://peraturan.bpk.go.id/Details/306587/peraturan-bapanas-no-6-tahun-2024', date '2024-06-20', ''),
  ('ref_ayam_konsumen', 'Daging ayam ras, harga acuan penjualan di konsumen', 'ceiling', 40000, 'pihps', 'com_7', 'retail_traditional', 'Peraturan Badan Pangan Nasional No. 6 Tahun 2024', 'https://peraturan.bpk.go.id/Details/306587/peraturan-bapanas-no-6-tahun-2024', date '2024-06-20', '')
) as v
where not exists (select 1 from intel_reference_prices);

do $$
declare t text;
begin
  foreach t in array array['intel_trade','intel_reference_prices'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
    execute format('grant select, insert, update, delete on %I to service_role', t);
  end loop;
end $$;

commit;

select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('intel_trade','intel_reference_prices')) as new_tables_3,
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'admin_all' and tablename in ('intel_trade','intel_reference_prices')) as policies_3,
  (select count(distinct table_name) from information_schema.role_table_grants where table_schema = 'public' and grantee = 'service_role' and privilege_type = 'INSERT' and table_name in ('intel_trade','intel_reference_prices')) as server_access_3,
  (select count(*) from intel_reference_prices) as reference_prices;
