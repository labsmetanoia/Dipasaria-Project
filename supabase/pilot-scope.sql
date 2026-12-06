-- Pilot scope: shrink what the site promises to what one founder can deliver every morning (launch-readiness
-- assessment, 5 December 2026: one route, restaurants first, about 25 products, one kitchen window and one household
-- window, six days a week, households free delivery from Rp 400,000).
--
-- NOT run automatically. Read it, change anything that does not fit your plan (the product list especially), then run
-- it once in Supabase → SQL Editor. Nothing is deleted: products, areas and slots are only switched off, and every one
-- of them can be switched back on from the back-office (Produk & stok, Pengaturan) or with the undo block at the end.

begin;

-- 1. One route. Only Jakarta Utara stays open; the other areas are switched off (their customers see them disappear
--    from the area list at checkout). Rename the area to the streets you actually serve if you like.
--    Shared drop points (apartment or office buildings) you add later in Pengaturan are new areas: add them after
--    running this, or they are switched off too if you run it again.
update delivery_areas set is_active = (id = 'a_utara');

-- 2. One kitchen window (05:00–08:00, restaurants) and one midday household window. The afternoon window is switched
--    off. Capacity = the drops one rider can really make in the window.
update delivery_slots set is_active = true, capacity = 12 where id = 's_dapur';
update delivery_slots set is_active = true, capacity = 8 where id = 's_pagi';
update delivery_slots set is_active = false where id = 's_sore';

-- 3. Six days a week: no deliveries on Sunday (7). Monday = 1 … Saturday = 6.
update settings set closed_weekdays = '{7}';

-- 4. Household free delivery from Rp 400,000 (restaurants stay at their own threshold).
update settings set free_delivery_retail = 400000;

-- 5. Launch range of about 25 products. Everything not listed is switched off ("hidden, not deleted"). Seasonal
--    pre-order products (with a campaign) are left as they are: their campaign decides when they show.
update products set is_active = id in (
  -- fresh fish (8)
  'p_kakap', 'p_kerapu', 'p_kembung', 'p_tongkol', 'p_bandeng', 'p_kakap_putih', 'p_baronang', 'p_nila',
  -- prawns and squid (3)
  'p_udang', 'p_cumi', 'p_windu',
  -- frozen seafood (4) and one freezer box
  'p_udang_beku', 'p_dori', 'p_salmon', 'p_fillet_kakap', 'p_box_keluarga',
  -- halal chicken (4)
  'p_ayam_segar', 'p_ayam_utuh', 'p_dada', 'p_sayap',
  -- eggs (2)
  'p_telur', 'p_telur_kampung',
  -- kitchen basics (4); no fresh produce (garlic, limes): a different supply chain and spoilage risk
  'p_minyak', 'p_kecap', 'p_sambal', 'p_saus_tiram'
)
where campaign_id is null;

commit;

-- Check what is now on sale:
-- select c.name, count(*) from products p join categories c on c.id = p.category_id where p.is_active group by c.name;

-- Undo (switch everything back on):
-- update delivery_areas set is_active = true;
-- update delivery_slots set is_active = true;
-- update settings set closed_weekdays = '{}', free_delivery_retail = 250000;
-- update products set is_active = true where campaign_id is null;
