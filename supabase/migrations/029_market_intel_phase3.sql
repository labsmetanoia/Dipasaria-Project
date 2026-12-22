-- Market intelligence, phase 3 (December 2026): Indonesia's trade by HS code (UN Comtrade) and reference prices set
-- by regulation. Run once in the Supabase SQL editor on an existing project after 028, then re-run
-- supabase/schema.sql. Safe to run more than once.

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
