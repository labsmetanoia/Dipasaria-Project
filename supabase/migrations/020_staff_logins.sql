-- Staff logins and the activity log (November 2026). Run once on an existing project, then re-run supabase/schema.sql
-- (it adds staff_request_code, staff_login and the row-level security for these tables).
create table if not exists staff (
  id text primary key default new_id('st'),
  name text not null check (length(trim(name)) between 2 and 60),
  phone text not null unique,
  role text not null check (role in ('finance', 'packer', 'driver')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create table if not exists staff_login_codes (
  phone text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists staff_sessions (
  token_hash text primary key,
  staff_id text not null references staff(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists activity_log (
  id text primary key default new_id('al'),
  at timestamptz not null default now(),
  actor_id text not null,
  actor_name text not null,
  role text not null,
  action text not null,
  target text not null default '',
  detail jsonb not null default '{}'::jsonb
);
