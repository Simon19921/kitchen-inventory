-- Member rights (owner request 2026-12-18, plan in docs/PLANS-M10.md section 6b).
--
-- Four levels: owner, manager (everything but deleting the household and handing it over),
-- member (uses everything, no household settings or people), recipes (sees the food, asks for
-- recipes, uses the shopping list; can't change the inventory or the settings).
-- Today's members become managers, so nobody loses a right on the day this ships; new people
-- join as members. A name for this household only can be given to each member.

alter table public.household_members drop constraint household_members_role_check;
update public.household_members set role = 'manager' where role = 'member';
alter table public.household_members
  add constraint household_members_role_check check (role in ('owner', 'manager', 'member', 'recipes'));

alter table public.household_members
  add column display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 60);
comment on column public.household_members.display_name is
  'The name shown for this person in this household (set by the owner or a manager); null: their own name.';

-- ---------------------------------------------------------------------------
-- Who can do what
-- ---------------------------------------------------------------------------

create function public.household_role(p_household_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.household_members m
  where m.household_id = p_household_id and m.user_id = (select auth.uid());
$$;

create function public.can_edit_inventory(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.household_role(p_household_id) in ('owner', 'manager', 'member'), false);
$$;

create function public.can_manage_household(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.household_role(p_household_id) in ('owner', 'manager'), false);
$$;

revoke execute on function public.household_role(uuid), public.can_edit_inventory(uuid), public.can_manage_household(uuid)
  from public, anon;
grant execute on function public.household_role(uuid), public.can_edit_inventory(uuid), public.can_manage_household(uuid)
  to authenticated;

-- Inventory: changed by those who may.
drop policy "inventory_items: members add" on public.inventory_items;
drop policy "inventory_items: members change" on public.inventory_items;
create policy "inventory_items: editors add"
  on public.inventory_items for insert to authenticated
  with check (public.can_edit_inventory(household_id));
create policy "inventory_items: editors change"
  on public.inventory_items for update to authenticated
  using (public.can_edit_inventory(household_id))
  with check (public.can_edit_inventory(household_id));

-- Household settings: name, diet, language; recipe sites; stores; invitation codes.
drop policy "households: members update" on public.households;
create policy "households: managers update"
  on public.households for update to authenticated
  using (public.can_manage_household(id))
  with check (public.can_manage_household(id));

drop policy "recipe_sites: members add" on public.recipe_sites;
drop policy "recipe_sites: members remove" on public.recipe_sites;
create policy "recipe_sites: managers add" on public.recipe_sites for insert to authenticated
  with check (public.can_manage_household(household_id));
create policy "recipe_sites: managers remove" on public.recipe_sites for delete to authenticated
  using (public.can_manage_household(household_id));

drop policy "stores: members add" on public.stores;
drop policy "stores: members edit" on public.stores;
drop policy "stores: members remove" on public.stores;
create policy "stores: managers add" on public.stores for insert to authenticated
  with check (public.can_manage_household(household_id));
create policy "stores: managers edit" on public.stores for update to authenticated
  using (public.can_manage_household(household_id))
  with check (public.can_manage_household(household_id));
create policy "stores: managers remove" on public.stores for delete to authenticated
  using (public.can_manage_household(household_id));

drop policy "invite_codes: members revoke" on public.invite_codes;
create policy "invite_codes: managers revoke"
  on public.invite_codes for delete to authenticated
  using (public.can_manage_household(household_id));

-- ---------------------------------------------------------------------------
-- Functions that now check the level
-- ---------------------------------------------------------------------------

/** Raises 'not_allowed' unless the caller may manage the household. */
create function public.require_manager(p_household_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_manage_household(p_household_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
end;
$$;
revoke execute on function public.require_manager(uuid) from public, anon, authenticated;

create or replace function public.create_invite(p_household_id uuid default null)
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
  perform public.require_manager(v_household_id);

  delete from public.invite_codes where household_id = v_household_id and kind = 'join' and not used;
  return public.insert_invite(v_household_id, 'join', interval '72 hours', v_uid);
end;
$$;

create or replace function public.create_app_invite(p_household_id uuid default null)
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
  perform public.require_manager(v_household_id);

  delete from public.invite_codes
  where household_id = v_household_id and kind = 'new_household' and not used and expires_at <= now();
  if (select count(*) from public.invite_codes
      where household_id = v_household_id and kind = 'new_household' and not used) >= 10 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;

  return public.insert_invite(v_household_id, 'new_household', interval '7 days', v_uid);
end;
$$;

-- The owner or a manager removes someone; a manager can never remove the owner.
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
  select * into v_member from public.household_members
  where household_id = v_household_id and user_id = v_uid;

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

-- Photos and typed changes change the inventory: only for those who may.
create or replace function public.use_ai_quota(p_kind text, p_amount integer default 1, p_household_id uuid default null)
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
  if p_kind not in ('photo', 'text', 'recipe') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 4 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  v_household_id := public.member_household((select auth.uid()), p_household_id);
  if p_kind in ('photo', 'text') and not public.can_edit_inventory(v_household_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  insert into public.ai_usage as u (household_id, day, kind, count)
  values (v_household_id, (now() at time zone 'America/Toronto')::date, p_kind, p_amount)
  on conflict (household_id, day, kind) do update set count = u.count + p_amount
  returning u.count into v_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Changing a member's level or name
-- ---------------------------------------------------------------------------

/**
 * Sets another member's level. Owner or manager; nobody changes the owner's level, and only the
 * owner hands over ownership ('owner': the target becomes owner, the caller becomes manager).
 */
create function public.set_member_role(p_household_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_mine text;
  v_target text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_role is null or p_role not in ('owner', 'manager', 'member', 'recipes') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  -- One change at a time per household, so two managers can't race the owner hand-over.
  perform pg_advisory_xact_lock(hashtext('household_roles:' || p_household_id::text));
  v_mine := public.household_role(p_household_id);
  if v_mine is null or v_mine not in ('owner', 'manager') then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select role into v_target from public.household_members
  where household_id = p_household_id and user_id = p_user_id;
  if v_target is null then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  if v_target = 'owner' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_role = 'owner' then
    if v_mine <> 'owner' then
      raise exception 'not_allowed' using errcode = 'P0001';
    end if;
    update public.household_members set role = 'manager'
    where household_id = p_household_id and user_id = v_uid;
  end if;
  update public.household_members set role = p_role
  where household_id = p_household_id and user_id = p_user_id;
end;
$$;

/** The name shown for a member in this household; null or blank goes back to their own name. */
create function public.set_member_name(p_household_id uuid, p_user_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  perform public.require_manager(p_household_id);
  if p_name is not null and char_length(btrim(p_name)) > 60 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  update public.household_members set display_name = nullif(btrim(coalesce(p_name, '')), '')
  where household_id = p_household_id and user_id = p_user_id;
  if not found then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.set_member_role(uuid, uuid, text), public.set_member_name(uuid, uuid, text)
  from public, anon;
grant execute on function public.set_member_role(uuid, uuid, text), public.set_member_name(uuid, uuid, text)
  to authenticated;
