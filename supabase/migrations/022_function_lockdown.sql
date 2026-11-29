-- Security fix (29 November 2026): some server functions added in November (staff sign-in, refund records, quotation
-- acceptance, lot freezing) were missing from the list that restricts functions to the server, so they could be called
-- with the public anon key. This locks every function in the public schema to the service role (is_admin() stays
-- callable for the row-level security policies). schema.sql now does the same on every run; run this once now, then
-- re-run schema.sql as usual.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public', f.sig);
    if f.proname = 'is_admin' then continue; end if;
    begin
      execute format('revoke all on function %s from anon, authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    exception when undefined_object then null;
    end;
  end loop;
end $$;
-- Sessions created through the open functions cannot be told apart from real ones: end every staff session (team
-- members sign in again with a WhatsApp code) and every pending staff code.
delete from staff_sessions;
delete from staff_login_codes;
