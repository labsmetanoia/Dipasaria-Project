-- Market intelligence, phase 4 (December 2026): price alerts the owner sets, and the record of when they fired.
-- Run once in the Supabase SQL editor on an existing project after 029, then re-run supabase/schema.sql.
-- Safe to run more than once. Projections need no table: they are worked out from the stored prices when shown.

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
