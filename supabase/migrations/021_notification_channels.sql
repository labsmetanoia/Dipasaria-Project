-- App notifications as a channel next to WhatsApp (November 2026). Run once on an existing project, then re-run
-- supabase/schema.sql (it creates push_subscriptions with its indexes and row-level security).
alter table settings add column if not exists notify_channels jsonb not null default '{}'::jsonb;
alter table settings add column if not exists wa_cost_idr numeric not null default 396;
alter table wa_messages drop constraint if exists wa_messages_status_check;
alter table wa_messages add constraint wa_messages_status_check check (status in ('queued','sending','sent','failed','manual','skipped','pushed'));
