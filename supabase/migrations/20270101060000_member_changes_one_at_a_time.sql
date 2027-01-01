-- Renamed from 20261230120000 on 2027-01-01: the hosted database already had a later migration (20261231010000_correct_outcome), so db push refused it.
-- In-depth review of 2026-12-30.
--
-- 1. Changes to a household's members wait for each other. Two people leaving at the same moment
--    could leave the household with no owner (each picked the other as the next owner), or empty
--    for good ("the last one out deletes the household" didn't happen). Leaving, removing someone,
--    joining and changing a level now take the lock set_member_role already takes, before they
--    read who is in the household.
-- 2. The shopping list's 300-line limit counts the removed lines too, up to 5000 in all: they stay
--    7 days (purge_old_rows), and adding then removing a line must not get around the limit, as
--    for the inventory (20261223090000_row_limits.sql).
-- 3. Someone in no household (a guest token is one call away) can fill only a small part of the
--    project's error log in an hour, so the members' own crash reports still get in.

create or replace function public.lock_household_members(p_household_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtext('household_roles:' || p_household_id::text));
$$;
revoke execute on function public.lock_household_members(uuid) from public, anon, authenticated;

create or replace function public.remove_member(p_user_id uuid, p_household_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
  v_target text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  begin
    v_household_id := public.member_household(v_uid, p_household_id);
  exception when others then
    raise exception 'not_owner' using errcode = 'P0001';
  end;
  perform public.lock_household_members(v_household_id);
  if not public.can_manage_household(v_household_id) then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if p_user_id = v_uid then
    raise exception 'cannot_remove_self' using errcode = 'P0001';
  end if;
  select role into v_target from public.household_members
  where household_id = v_household_id and user_id = p_user_id;
  if v_target is null then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  if v_target = 'owner' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  delete from public.household_members where household_id = v_household_id and user_id = p_user_id;
end;
$$;

-- When the owner leaves, a manager takes over first (the longest-standing), else anyone.
create or replace function public.leave_household(p_household_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
  v_member public.household_members;
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_household_id := public.member_household(v_uid, p_household_id);
  perform public.lock_household_members(v_household_id);
  select * into v_member from public.household_members
  where household_id = v_household_id and user_id = v_uid;
  -- Removed by someone else while waiting for the lock: already out.
  if v_member.user_id is null then
    return;
  end if;

  delete from public.household_members where household_id = v_household_id and user_id = v_uid;

  if not exists (select 1 from public.household_members where household_id = v_household_id) then
    delete from public.households where id = v_household_id;
  elsif v_member.role = 'owner' then
    select user_id into v_next from public.household_members
    where household_id = v_household_id
    order by (role = 'manager') desc, (role = 'member') desc, joined_at
    limit 1;
    update public.household_members set role = 'owner'
    where household_id = v_household_id and user_id = v_next;
  end if;
end;
$$;

create or replace function public.join_household(p_code text)
returns public.households
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_invite public.invite_codes;
  v_household public.households;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_invite from public.invite_codes where code = v_code for update;
  -- Same error whether the code is unknown, used, expired or of the other kind: reveals nothing.
  if v_invite.id is null or v_invite.used or v_invite.expires_at <= now() or v_invite.kind <> 'join' then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  perform public.lock_household_members(v_invite.household_id);
  -- The last member left while this waited: the household is gone.
  if not exists (select 1 from public.households where id = v_invite.household_id) then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.household_members
             where household_id = v_invite.household_id and user_id = v_uid) then
    -- The code stays usable for the person it was meant for.
    raise exception 'already_member' using errcode = 'P0001';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_invite.household_id, v_uid, 'member');

  update public.invite_codes
  set used = true, used_by = v_uid, used_at = now()
  where id = v_invite.id;

  select * into v_household from public.households where id = v_invite.household_id;
  return v_household;
end;
$$;

-- 2. The shopping list.
create or replace function public.limit_shopping_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.shopping_list_items i
      where i.household_id = new.household_id and i.deleted_at is null) >= 300 then
    raise exception 'list_full' using errcode = 'P0001';
  end if;
  if (select count(*) from public.shopping_list_items i where i.household_id = new.household_id) >= 5000 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_shopping_list() from public, anon, authenticated;

-- 3. The error log.
create or replace function public.log_app_error(p_kind text, p_code text, p_screen text, p_version text, p_detail text default null, p_platform text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if (select count(*) from diagnostics.app_errors where at > now() - interval '1 hour') >= 200 then
    return;
  end if;
  -- In no household: at most 20 lines an hour in all, so the rest stays for the members.
  if not exists (select 1 from public.household_members where user_id = auth.uid())
     and (select count(*) from diagnostics.app_errors where at > now() - interval '1 hour') >= 20 then
    return;
  end if;
  delete from diagnostics.app_errors where at < now() - interval '30 days';
  insert into diagnostics.app_errors (kind, code, screen, version, detail, platform)
  values (p_kind, p_code, p_screen, p_version, nullif(p_detail, ''), nullif(p_platform, ''));
end;
$$;
revoke execute on function public.log_app_error(text, text, text, text, text, text) from public, anon;
grant execute on function public.log_app_error(text, text, text, text, text, text) to authenticated;
