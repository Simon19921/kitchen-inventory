-- Smaller ideas (owner, 2026-12-18: "implement them all"; plan in docs/PLANS-M10.md section 7).
--
-- 1. What we threw away. A removed item can say why: used up or thrown out. Each household keeps
--    a count per month (Québec time), so Home can say "this month: 21 used, 3 thrown out". The
--    count lives apart from the items, which are deleted for good 7 days after removal. Putting an
--    item back (Undo) takes it off the count again.
-- 2. Regulars. Each household's list of weekly basics (milk, bread, eggs) that one tap adds to
--    the shopping list. Names only, no prices.

-- ---- 1. Used up or thrown out --------------------------------------------------------------

alter table public.inventory_items
  add column removed_as text check (removed_as in ('used', 'thrown'));
comment on column public.inventory_items.removed_as is
  'Why the item was removed: used (used up) or thrown (thrown out); null: not said (a place cleared, an old removal).';
grant update (removed_as) on public.inventory_items to authenticated;

create table public.food_outcomes (
  household_id uuid not null references public.households (id) on delete cascade,
  -- First day of the month, in Québec time.
  month date not null,
  used integer not null default 0 check (used >= 0),
  thrown integer not null default 0 check (thrown >= 0),
  primary key (household_id, month)
);
comment on table public.food_outcomes is
  'How many items each household used up and threw out, per month. Written only by the inventory trigger.';

alter table public.food_outcomes enable row level security;
create policy "food_outcomes: members read" on public.food_outcomes for select to authenticated
  using (public.is_household_member(household_id));
revoke all on public.food_outcomes from anon, authenticated;
grant select on public.food_outcomes to authenticated;

create function public.count_food_outcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date;
begin
  if old.deleted_at is null and new.deleted_at is not null then
    -- Removed: counted when a reason is given.
    if new.removed_as is null then
      return new;
    end if;
    v_month := date_trunc('month', now() at time zone 'America/Toronto')::date;
    insert into public.food_outcomes as f (household_id, month, used, thrown)
    values (new.household_id, v_month, (new.removed_as = 'used')::int, (new.removed_as = 'thrown')::int)
    on conflict (household_id, month) do update
      set used = f.used + excluded.used, thrown = f.thrown + excluded.thrown;
  elsif old.deleted_at is not null and new.deleted_at is null then
    -- Put back (Undo): no longer counted, in the month it was counted in.
    if old.removed_as is not null then
      v_month := date_trunc('month', old.deleted_at at time zone 'America/Toronto')::date;
      update public.food_outcomes f
        set used = greatest(f.used - (old.removed_as = 'used')::int, 0),
            thrown = greatest(f.thrown - (old.removed_as = 'thrown')::int, 0)
        where f.household_id = old.household_id and f.month = v_month;
    end if;
    new.removed_as := null;
  elsif new.deleted_at is not null then
    -- Already removed: the reason can't change afterwards (it would not be counted).
    new.removed_as := old.removed_as;
  elsif new.removed_as is not null then
    -- A current item has no reason.
    new.removed_as := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.count_food_outcome() from public, anon, authenticated;
create trigger inventory_items_count_outcome
  before update of deleted_at, removed_as on public.inventory_items
  for each row execute function public.count_food_outcome();

-- ---- 2. Regulars ---------------------------------------------------------------------------

create table public.regular_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  quantity text check (char_length(quantity) <= 40),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create unique index regular_items_household_name_idx on public.regular_items (household_id, lower(btrim(name)));
create index regular_items_created_by_idx on public.regular_items (created_by);

-- At most 100 regulars per household.
create function public.limit_regular_items()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.regular_items r where r.household_id = new.household_id) >= 100 then
    raise exception 'regulars_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_regular_items() from public, anon, authenticated;
create trigger regular_items_limit before insert on public.regular_items
  for each row execute function public.limit_regular_items();

-- Like the shopping list: every member (the "Recipes and list" level too).
alter table public.regular_items enable row level security;
create policy "regular_items: members read" on public.regular_items for select to authenticated
  using (public.is_household_member(household_id));
create policy "regular_items: members add" on public.regular_items for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "regular_items: members remove" on public.regular_items for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.regular_items from anon, authenticated;
grant select, delete on public.regular_items to authenticated;
grant insert (household_id, name, quantity) on public.regular_items to authenticated;
