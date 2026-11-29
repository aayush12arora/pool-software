-- Security hardening (Supabase database linter):
-- 1. Pin search_path on every public function.
-- 2. Internal helpers are not callable by anonymous users; the trigger
--    function is not callable at all via the API.
-- 3. Move extensions out of the exposed public schema.

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', f.sig);
  end loop;
end $$;

revoke all on function public.handle_new_user() from public;
revoke all on function public.current_user_role() from public;
revoke all on function public.is_active_staff() from public;
revoke all on function public.has_role(public.user_role[]) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.handle_new_user() from anon, authenticated;
    revoke all on function public.current_user_role() from anon;
    revoke all on function public.is_active_staff() from anon;
    revoke all on function public.has_role(public.user_role[]) from anon;
    -- RLS policies evaluate these as the signed-in user, so keep them executable.
    grant execute on function public.current_user_role() to authenticated;
    grant execute on function public.is_active_staff() to authenticated;
    grant execute on function public.has_role(public.user_role[]) to authenticated;
  end if;
end $$;

create schema if not exists extensions;
do $$
begin
  if exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm' and n.nspname = 'public') then
    alter extension pg_trgm set schema extensions;
  end if;
  if exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'btree_gist' and n.nspname = 'public') then
    alter extension btree_gist set schema extensions;
  end if;
end $$;
