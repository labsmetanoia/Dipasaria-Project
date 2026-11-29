-- Corporate gift batches (November 2026). Run once on an existing project, then re-run supabase/schema.sql
-- (it replaces place_order with the batch-aware version, adds place_gift_batch and the row-level security).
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
alter table orders add column if not exists gift_batch_id text references gift_batches(id) on delete set null;
