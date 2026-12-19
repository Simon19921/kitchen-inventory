-- Week plan (owner list of smaller ideas, 2026-12-18: "implement them all"): the household picks
-- recipes for the coming days; what they need and the household doesn't have goes on the list
-- in one tap. A planned recipe is a saved recipe of the same household (the app saves it first),
-- so it opens, scales and cooks like any saved recipe, and leaves the plan when it is unsaved.

-- A plan line must point at a saved recipe of its own household (composite key below).
alter table public.saved_recipes add constraint saved_recipes_id_household_key unique (id, household_id);

create table public.meal_plan (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  day date not null,
  saved_recipe_id uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  foreign key (saved_recipe_id, household_id) references public.saved_recipes (id, household_id) on delete cascade,
  unique (household_id, day, saved_recipe_id)
);
create index meal_plan_household_day_idx on public.meal_plan (household_id, day);
create index meal_plan_saved_recipe_idx on public.meal_plan (saved_recipe_id, household_id);
create index meal_plan_created_by_idx on public.meal_plan (created_by);

-- Only from yesterday to two weeks ahead (Québec time), and at most 40 lines per household.
create function public.check_meal_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Toronto')::date;
begin
  if new.day < v_today - 1 or new.day > v_today + 13 then
    raise exception 'plan_day' using errcode = 'P0001';
  end if;
  if (select count(*) from public.meal_plan p where p.household_id = new.household_id) >= 40 then
    raise exception 'plan_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_meal_plan() from public, anon, authenticated;
create trigger meal_plan_check before insert on public.meal_plan
  for each row execute function public.check_meal_plan();

alter table public.meal_plan enable row level security;
create policy "meal_plan: members read" on public.meal_plan for select to authenticated
  using (public.is_household_member(household_id));
create policy "meal_plan: members plan" on public.meal_plan for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "meal_plan: members remove" on public.meal_plan for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.meal_plan from anon, authenticated;
grant select, delete on public.meal_plan to authenticated;
grant insert (household_id, day, saved_recipe_id) on public.meal_plan to authenticated;

-- Days more than a week old are of no use: deleted once a day.
select cron.schedule('purge-meal-plan', '43 8 * * *',
  $$delete from public.meal_plan where day < (now() at time zone 'America/Toronto')::date - 7$$);
