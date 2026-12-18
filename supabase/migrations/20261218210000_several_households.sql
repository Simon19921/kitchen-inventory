-- M10: one person in several households (owner request 2026-12-18, plan in docs/PLANS-M10.md).
--
-- * A person can be in up to 5 households. Each stays separate: the Row-Level Security rules
--   already check membership per household (is_household_member), so nothing changes there.
-- * Functions that used to find "the caller's household" now take the household explicitly
--   (p_household_id). Without it they use the caller's only household, so the app that was
--   loaded before this update keeps working; with several households and no household given
--   they refuse with 'choose_household'.
-- * Joining a second household uses the usual invite. Creating another household needs no
--   "Share the app" code once the person already belongs to one (they were invited once).

alter table public.household_members drop constraint household_members_one_household_per_user;
-- The primary key starts with household_id; "my households" looks up by user.
create index household_members_user_id_idx on public.household_members (user_id);

-- ---------------------------------------------------------------------------
-- At most 5 households per person
-- ---------------------------------------------------------------------------

create function public.limit_households_per_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One at a time per person, so two joins at once can't pass the limit together.
  perform pg_advisory_xact_lock(hashtext('household_members:' || new.user_id::text));
  if (select count(*) from public.household_members where user_id = new.user_id) >= 5 then
    raise exception 'too_many_households' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_households_per_user() from public, anon, authenticated;

create trigger limit_households_per_user
  before insert on public.household_members
  for each row execute function public.limit_households_per_user();

-- ---------------------------------------------------------------------------
-- Which household a request is for
-- ---------------------------------------------------------------------------

create function public.member_household(p_user_id uuid, p_household_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if p_household_id is not null then
    if exists (select 1 from public.household_members m
               where m.household_id = p_household_id and m.user_id = p_user_id) then
      return p_household_id;
    end if;
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;
  select array_agg(m.household_id order by m.joined_at) into v_ids
  from public.household_members m where m.user_id = p_user_id;
  if v_ids is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;
  if cardinality(v_ids) > 1 then
    raise exception 'choose_household' using errcode = 'P0001';
  end if;
  return v_ids[1];
end;
$$;
comment on function public.member_household(uuid, uuid) is
  'The household a request is for: the one given (the person must be a member), else their only one.';
revoke execute on function public.member_household(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Creating and joining
-- ---------------------------------------------------------------------------

create or replace function public.create_household(p_name text, p_code text)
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
  v_member boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_member := exists (select 1 from public.household_members where user_id = v_uid);

  -- A first household needs a "Share the app" code; someone already in a household doesn't.
  if not v_member or v_code <> '' then
    select * into v_invite from public.invite_codes where code = v_code for update;
    if v_invite.id is null or v_invite.used or v_invite.expires_at <= now() or v_invite.kind <> 'new_household' then
      raise exception 'invalid_invite' using errcode = 'P0001';
    end if;
  end if;

  insert into public.households (name, created_by)
  values (btrim(p_name), v_uid)
  returning * into v_household;

  -- The 5-household limit is checked here (trigger); it rolls the new household back too.
  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, v_uid, 'owner');

  if v_invite.id is not null then
    update public.invite_codes
    set used = true, used_by = v_uid, used_at = now()
    where id = v_invite.id;
  end if;

  return v_household;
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

-- ---------------------------------------------------------------------------
-- Invites, leaving, removing, deleting: for one household
-- ---------------------------------------------------------------------------

drop function public.create_invite();
create function public.create_invite(p_household_id uuid default null)
returns public.invite_codes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_household_id := public.member_household(v_uid, p_household_id);

  -- One live join code per household: a new code replaces any unused one.
  delete from public.invite_codes where household_id = v_household_id and kind = 'join' and not used;

  return public.insert_invite(v_household_id, 'join', interval '72 hours', v_uid);
end;
$$;

drop function public.create_app_invite();
create function public.create_app_invite(p_household_id uuid default null)
returns public.invite_codes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_household_id := public.member_household(v_uid, p_household_id);

  delete from public.invite_codes
  where household_id = v_household_id and kind = 'new_household' and not used and expires_at <= now();
  -- Each share makes its own code; 10 waiting at once is plenty for a family.
  if (select count(*) from public.invite_codes
      where household_id = v_household_id and kind = 'new_household' and not used) >= 10 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;

  return public.insert_invite(v_household_id, 'new_household', interval '7 days', v_uid);
end;
$$;

drop function public.leave_household();
create function public.leave_household(p_household_id uuid default null)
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
  select * into v_member from public.household_members
  where household_id = v_household_id and user_id = v_uid;

  delete from public.household_members where household_id = v_household_id and user_id = v_uid;

  if not exists (select 1 from public.household_members where household_id = v_household_id) then
    -- Last member: the household and everything in it goes (cascade).
    delete from public.households where id = v_household_id;
  elsif v_member.role = 'owner' then
    -- Hand ownership to the longest-standing remaining member.
    select user_id into v_next from public.household_members
    where household_id = v_household_id
    order by joined_at
    limit 1;
    update public.household_members set role = 'owner'
    where household_id = v_household_id and user_id = v_next;
  end if;
end;
$$;

drop function public.remove_member(uuid);
create function public.remove_member(p_user_id uuid, p_household_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  begin
    v_household_id := public.member_household(v_uid, p_household_id);
  exception when others then
    raise exception 'not_owner' using errcode = 'P0001';
  end;
  if not exists (select 1 from public.household_members
                 where household_id = v_household_id and user_id = v_uid and role = 'owner') then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if p_user_id = v_uid then
    raise exception 'cannot_remove_self' using errcode = 'P0001';
  end if;
  delete from public.household_members
  where household_id = v_household_id and user_id = p_user_id;
  if not found then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
end;
$$;

drop function public.delete_household(text);
create function public.delete_household(p_confirm_name text, p_household_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household public.households;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  -- Without a household given: the one the caller owns, if exactly one (the app before M10).
  select h.* into v_household
  from public.households h
  join public.household_members m on m.household_id = h.id
  where m.user_id = v_uid and m.role = 'owner'
    and (p_household_id is null or h.id = p_household_id)
    and (p_household_id is not null
         or (select count(*) from public.household_members o where o.user_id = v_uid and o.role = 'owner') = 1);
  if v_household.id is null then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if lower(btrim(coalesce(p_confirm_name, ''))) <> lower(btrim(v_household.name)) then
    raise exception 'wrong_name' using errcode = 'P0001';
  end if;
  delete from public.households where id = v_household.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- AI limits and web searches: counted for the household the request is for
-- ---------------------------------------------------------------------------

drop function public.use_ai_quota(text, integer);
create function public.use_ai_quota(p_kind text, p_amount integer default 1, p_household_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  -- Web searches go through use_web_search (they also have a limit for all households).
  if p_kind not in ('photo', 'text', 'recipe') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 4 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  v_household_id := public.member_household((select auth.uid()), p_household_id);

  insert into public.ai_usage as u (household_id, day, kind, count)
  values (v_household_id, (now() at time zone 'America/Toronto')::date, p_kind, p_amount)
  on conflict (household_id, day, kind) do update set count = u.count + p_amount
  returning u.count into v_count;
  return v_count;
end;
$$;

drop function public.refund_ai_quota(uuid, text, integer);
create function public.refund_ai_quota(p_user_id uuid, p_kind text, p_amount integer default 1, p_household_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_amount is null or p_amount < 1 or p_amount > 4 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  update public.ai_usage u
  set count = greatest(u.count - p_amount, 0)
  where u.household_id = public.member_household(p_user_id, p_household_id)
    and u.day = (now() at time zone 'America/Toronto')::date
    and u.kind = p_kind;
end;
$$;

drop function public.use_web_search(integer, integer);
create function public.use_web_search(p_household_limit integer, p_project_limit integer, p_household_id uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_day date := (now() at time zone 'America/Los_Angeles')::date;
  v_local_day date := (now() at time zone 'America/Toronto')::date;
  v_mine integer;
  v_all integer;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_household_limit is null or p_household_limit < 0 or p_household_limit > 50
     or p_project_limit is null or p_project_limit < 0 or p_project_limit > 1000 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  v_household_id := public.member_household((select auth.uid()), p_household_id);

  -- One at a time, so two requests can't both take the last search.
  perform pg_advisory_xact_lock(hashtext('web_search_usage'));
  select coalesce((select u.count from public.ai_usage u
                   where u.household_id = v_household_id and u.day = v_local_day and u.kind = 'search'), 0)
    into v_mine;
  select coalesce((select w.count from private.web_search_usage w where w.day = v_day), 0) into v_all;
  if v_mine >= p_household_limit or v_all >= p_project_limit then
    return false;
  end if;

  insert into public.ai_usage as u (household_id, day, kind, count)
  values (v_household_id, v_local_day, 'search', 1)
  on conflict (household_id, day, kind) do update set count = u.count + 1;
  insert into private.web_search_usage as w (day, count) values (v_day, 1)
  on conflict (day) do update set count = w.count + 1;
  return true;
end;
$$;

drop function public.refund_web_search(uuid);
create function public.refund_web_search(p_user_id uuid, p_household_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_usage u set count = greatest(u.count - 1, 0)
  where u.household_id = public.member_household(p_user_id, p_household_id)
    and u.day = (now() at time zone 'America/Toronto')::date
    and u.kind = 'search';
  update private.web_search_usage w set count = greatest(w.count - 1, 0)
  where w.day = (now() at time zone 'America/Los_Angeles')::date;
end;
$$;

-- ---------------------------------------------------------------------------
-- Morning alerts: each item says which household it is in
-- ---------------------------------------------------------------------------

create or replace function public.due_expiry_alerts(p_now timestamptz default now(), p_user uuid default null)
returns table (user_id uuid, language text, days_before smallint, items jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidates as (
    select p.id, p.preferred_language, p.notify_days_before,
           (p_now at time zone p.time_zone)::date as local_day
    from public.profiles p
    where exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
      and case
        when p_user is not null then p.id = p_user
        else (p_now at time zone p.time_zone)::time >= p.notify_time
         and (p_now at time zone p.time_zone)::time < p.notify_time + interval '3 hours'
         and p.last_expiry_check is distinct from (p_now at time zone p.time_zone)::date
      end
  ),
  marked as (
    update public.profiles p
    set last_expiry_check = c.local_day
    from candidates c
    where p.id = c.id and p_user is null
    returning p.id
  )
  select c.id, c.preferred_language, c.notify_days_before,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'daysLeft', i.expires_on - c.local_day,
                                          'household', h.name)
                       order by i.expires_on, i.name)
      from public.inventory_items i
      join public.household_members m on m.household_id = i.household_id
      join public.households h on h.id = i.household_id
      where m.user_id = c.id
        and i.deleted_at is null
        and i.status <> 'used_up'
        and i.expires_on between c.local_day and c.local_day + c.notify_days_before
    ), '[]'::jsonb)
  from candidates c;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what (same as before, with the new signatures)
-- ---------------------------------------------------------------------------

revoke execute on function
  public.create_invite(uuid),
  public.create_app_invite(uuid),
  public.leave_household(uuid),
  public.remove_member(uuid, uuid),
  public.delete_household(text, uuid),
  public.use_ai_quota(text, integer, uuid),
  public.use_web_search(integer, integer, uuid),
  public.refund_ai_quota(uuid, text, integer, uuid),
  public.refund_web_search(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.create_invite(uuid),
  public.create_app_invite(uuid),
  public.leave_household(uuid),
  public.remove_member(uuid, uuid),
  public.delete_household(text, uuid),
  public.use_ai_quota(text, integer, uuid),
  public.use_web_search(integer, integer, uuid)
to authenticated;

grant execute on function
  public.refund_ai_quota(uuid, text, integer, uuid),
  public.refund_web_search(uuid, uuid)
to service_role;
