-- Lot records (November 2026). Run once on an existing project, then re-run supabase/schema.sql (it adds the lot-code
-- trigger, freeze_order_lots, the constraints and the two storage buckets "lot-photos" and "documents").
alter table purchases add column if not exists lot_code text;
alter table purchases add column if not exists bought_at timestamptz;
alter table purchases add column if not exists photo_url text;
alter table purchases add column if not exists photo_path text;
alter table order_items add column if not exists lot_code text;
alter table orders add column if not exists temp_packed numeric;
alter table orders add column if not exists temp_dispatch numeric;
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
-- Lot codes for purchases logged before this migration (numbered per delivery date, oldest first)
update purchases p set lot_code = x.code, bought_at = coalesce(p.bought_at, p.created_at)
  from (select id, 'L-' || to_char(delivery_date, 'YYMMDD') || '-' || lpad(row_number() over (partition by delivery_date order by created_at, id)::text, 2, '0') as code
          from purchases where kind = 'purchase' and lot_code is null) x
 where p.id = x.id;
