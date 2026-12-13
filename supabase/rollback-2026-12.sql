-- Rollback of upgrade-2026-12.sql: puts back the catalogue text exactly as it was before the upgrade, from the copy
-- the upgrade saved in schema backup_20261206. Run it only if you need to undo the text changes. New columns and
-- tables stay (the previous version of the site simply ignores them). To go back to the previous site version too,
-- open Netlify → Deploys, choose the deploy before the upgrade, and click "Publish deploy".
begin;
update categories c set name = b.name, description = b.description from backup_20261206.categories b where b.id = c.id;
update campaigns c set name = b.name, intro = b.intro from backup_20261206.campaigns b where b.id = c.id;
update products p set name = b.name, description = b.description, origin = b.origin, storage_note = b.storage_note from backup_20261206.products b where b.id = p.id;
update variants v set label = b.label, min_qty = b.min_qty from backup_20261206.variants b where b.id = v.id;
update prep_options o set label = b.label, note = b.note from backup_20261206.prep_options b where b.id = o.id;
update delivery_areas a set name = b.name from backup_20261206.delivery_areas b where b.id = a.id;
update delivery_slots s set label = b.label from backup_20261206.delivery_slots b where b.id = s.id;
update promos p set description = b.description from backup_20261206.promos b where b.id = p.id;
update settings s set tagline = b.tagline from backup_20261206.settings b where b.id = s.id;
commit;
