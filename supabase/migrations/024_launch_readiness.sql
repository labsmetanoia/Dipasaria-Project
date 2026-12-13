-- Launch-readiness fixes (December 2026, from the assessment of 5 December 2026). Run once in the Supabase SQL editor
-- on an existing project, then re-run supabase/schema.sql (it adds the closed-weekday check to place_order and grants
-- the server role access to the new columns). Safe to run more than once.

-- Seller identity (footer, terms of sale) and weekdays without deliveries (1 = Monday … 7 = Sunday).
alter table settings add column if not exists nib text;
alter table settings add column if not exists legal_address text;
alter table settings add column if not exists closed_weekdays smallint[] not null default '{}';

-- Photo of each order line on the scale, shown to the customer next to the weight with the final invoice.
alter table order_items add column if not exists photo_url text;
alter table order_items add column if not exists photo_path text;

-- Whole fish by the kilo: the smallest order is one fish at the lower bound of its size grade (a 1–2 kg fish cannot be
-- delivered whole as 0.5 kg). Only the starter sizes still at the old 0.5 kg minimum are changed; sizes the owner has
-- edited since are left alone (the back-office now refuses a minimum below one fish when a size is saved).
update variants set min_qty = 1 where id in ('v_kakap_l', 'v_kerapu', 'v_kputih_l', 'v_kputih_s', 'v_kuwe') and min_qty = 0.5 and step_qty = 0.5;
update variants set min_qty = 3 where id = 'v_tutuh' and min_qty = 0.5 and step_qty = 0.5;
