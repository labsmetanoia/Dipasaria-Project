-- One-paste upgrade for market intelligence, phase 4 (price alerts), December 2026.
-- Run it after supabase/upgrade-2026-12-intel-3.sql.
-- Paste the whole file into Supabase → SQL Editor → New query, and click Run. It only ADDS two empty tables; no
-- existing row is changed, so no backup step is needed. It runs as one transaction (all or nothing) and is safe to
-- run more than once.
-- The last result row should read: new_tables_4 = 2, policies_4 = 2, server_access_4 = 2, once_per_day_rule = true.
-- To undo: drop table intel_alert_events, intel_alert_rules;

begin;

create table if not exists intel_alert_rules (
  id text primary key default new_id('alr'),
  series_id text not null references intel_series(id) on delete cascade,
  kind text not null check (kind in ('above','below','move','extreme','unusual')),
  threshold numeric check (threshold is null or threshold > 0),
  window_days int not null default 7 check (window_days between 1 and 366),
  active boolean not null default true,
  armed boolean not null default true,
  last_fired_on date,
  created_at timestamptz not null default now(),
  check (kind in ('extreme','unusual') or threshold is not null)
);

create table if not exists intel_alert_events (
  id text primary key default new_id('ale'),
  rule_id text references intel_alert_rules(id) on delete set null,
  series_id text not null,
  fired_on date not null,
  title text not null,
  body text not null default '',
  value numeric not null,
  as_of date not null,
  sent boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists intel_alert_events_once_idx on intel_alert_events (rule_id, fired_on);
create index if not exists intel_alert_events_day_idx on intel_alert_events (fired_on desc);

do $$
declare t text;
begin
  foreach t in array array['intel_alert_rules','intel_alert_events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
    execute format('grant select, insert, update, delete on %I to service_role', t);
  end loop;
end $$;

commit;

select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('intel_alert_rules','intel_alert_events')) as new_tables_4,
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'admin_all' and tablename in ('intel_alert_rules','intel_alert_events')) as policies_4,
  (select count(distinct table_name) from information_schema.role_table_grants where table_schema = 'public' and grantee = 'service_role' and privilege_type = 'INSERT' and table_name in ('intel_alert_rules','intel_alert_events')) as server_access_4,
  (select count(*) = 1 from pg_indexes where schemaname = 'public' and indexname = 'intel_alert_events_once_idx') as once_per_day_rule;
