-- The usuals' amount can be changed, a usual can be put in another aisle, and the household keeps
-- its own order of aisles (owner request 2026-12-22).

-- Null: the app places the food from its name.
alter table public.regular_items
  add column aisle text check (aisle ~ '^[a-z]{1,20}$');

-- Like adding and removing: every member (the "Recipes and list" level too).
create policy "regular_items: members change" on public.regular_items for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
grant insert (aisle), update (name, quantity, aisle) on public.regular_items to authenticated;

-- The aisles in the order of the household's store. A table of its own, not a column of
-- households: every member uses the list, while only managers change the household.
create table public.shopping_settings (
  household_id uuid primary key references public.households (id) on delete cascade,
  aisle_order text[] not null default '{}'
    check (cardinality(aisle_order) <= 20 and char_length(array_to_string(aisle_order, ',', '')) <= 420)
);
alter table public.shopping_settings enable row level security;
create policy "shopping_settings: members read" on public.shopping_settings for select to authenticated
  using (public.is_household_member(household_id));
create policy "shopping_settings: members add" on public.shopping_settings for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "shopping_settings: members change" on public.shopping_settings for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.shopping_settings from anon, authenticated;
grant select, insert (household_id, aisle_order), update (aisle_order) on public.shopping_settings to authenticated;
