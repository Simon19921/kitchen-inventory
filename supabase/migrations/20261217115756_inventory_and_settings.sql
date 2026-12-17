-- M2: inventory items with real-time sync, unit preference, leave household / remove member.
--
-- Removing an item is a soft delete (deleted_at). Reason: Supabase Realtime cannot apply
-- Row-Level Security to DELETE events, so hard deletes would either not reach the other
-- member or (with replica identity full) could expose rows to other households. An UPDATE
-- that sets deleted_at is checked by RLS like any other change.

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- Normalized English key used for matching (filled by the AI from M3; may be null).
  canonical_name text check (char_length(canonical_name) <= 120),
  category text not null default 'other' check (category in (
    'produce', 'fruit', 'dairy', 'eggs', 'meat', 'seafood', 'bakery', 'grains',
    'canned', 'condiments', 'snacks', 'beverages', 'frozen', 'leftovers', 'other'
  )),
  quantity numeric(10, 2) check (quantity is null or quantity >= 0),
  unit text check (char_length(unit) <= 20),
  location text not null check (location in ('fridge', 'freezer', 'pantry')),
  added_at timestamptz not null default now(),
  expires_on date,
  status text not null default 'ok' check (status in ('ok', 'maybe_spoiled', 'used_up')),
  confirmed boolean not null default true,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz
);
comment on column public.inventory_items.deleted_at is
  'Soft delete: set by the app instead of DELETE so the change reaches other members through RLS-checked Realtime.';

create index inventory_items_household_live_idx
  on public.inventory_items (household_id, expires_on)
  where deleted_at is null;

create function public.touch_inventory_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger inventory_items_touch
  before insert or update on public.inventory_items
  for each row execute function public.touch_inventory_item();

alter table public.inventory_items enable row level security;

create policy "inventory_items: members read"
  on public.inventory_items for select to authenticated
  using (public.is_household_member(household_id));

create policy "inventory_items: members add"
  on public.inventory_items for insert to authenticated
  with check (public.is_household_member(household_id));

create policy "inventory_items: members change"
  on public.inventory_items for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

revoke all on public.inventory_items from anon, authenticated;
grant select on public.inventory_items to authenticated;
grant insert (id, household_id, name, canonical_name, category, quantity, unit, location, expires_on, status, confirmed)
  on public.inventory_items to authenticated;
-- No household_id: an item cannot be moved to another household. No DELETE: soft delete.
grant update (name, canonical_name, category, quantity, unit, location, expires_on, status, confirmed, deleted_at)
  on public.inventory_items to authenticated;

revoke execute on function public.touch_inventory_item() from public, anon, authenticated;

-- Real-time sync (Development Plan section 4). Default replica identity on purpose: see the
-- note at the top of this file.
alter publication supabase_realtime add table public.inventory_items;

-- ---------------------------------------------------------------------------
-- Preferences
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column units text not null default 'metric' check (units in ('metric', 'imperial'));
grant update (units) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Leave household / remove member
-- ---------------------------------------------------------------------------

create function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_member public.household_members;
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into v_member from public.household_members where user_id = v_uid;
  if v_member.user_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

  delete from public.household_members where user_id = v_uid;

  if not exists (select 1 from public.household_members where household_id = v_member.household_id) then
    -- Last member: the household and everything in it goes (cascade).
    delete from public.households where id = v_member.household_id;
  elsif v_member.role = 'owner' then
    -- Hand ownership to the longest-standing remaining member.
    select user_id into v_next from public.household_members
    where household_id = v_member.household_id
    order by joined_at
    limit 1;
    update public.household_members set role = 'owner'
    where household_id = v_member.household_id and user_id = v_next;
  end if;
end;
$$;

create function public.remove_member(p_user_id uuid)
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
  select household_id into v_household_id from public.household_members
  where user_id = v_uid and role = 'owner';
  if v_household_id is null then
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

revoke execute on function public.leave_household(), public.remove_member(uuid) from public, anon, authenticated;
grant execute on function public.leave_household(), public.remove_member(uuid) to authenticated;
