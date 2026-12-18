-- Sign-in with an invitation code (owner choice 2026-12-18): an invited person gets a guest
-- (anonymous) account, then uses the code to join or start a household as before. Guests who
-- never joined a household (a mistyped code, a closed app) are deleted after 2 days, since
-- Supabase does not remove anonymous accounts itself.

create schema if not exists private;

/** Deletes guest accounts older than 2 days that belong to no household. Returns how many. */
create function private.delete_stale_guests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with gone as (
    delete from auth.users u
    where u.is_anonymous
      and u.created_at < now() - interval '2 days'
      and not exists (select 1 from public.household_members m where m.user_id = u.id)
    returning 1
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;
revoke execute on function private.delete_stale_guests() from public, anon, authenticated;

select cron.schedule('delete-stale-guests', '23 9 * * *', 'select private.delete_stale_guests()');
