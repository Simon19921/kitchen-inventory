-- Week plan generator (owner request 2026-12-19): the AI fills the chosen days and meals from
-- the inventory. A plan line now says which meal it is, and whether it is the leftovers of a
-- supper (eaten at the next workday's lunch). Recipes the generator saved are marked with the
-- day they are planned for and leave the saved list after that day, unless they were starred.

alter table public.meal_plan
  add column meal text not null default 'supper' check (meal in ('breakfast', 'lunch', 'supper')),
  add column leftovers boolean not null default false;
grant insert (meal, leftovers) on public.meal_plan to authenticated;

-- Each meal of a day once per recipe: a leftovers lunch on the day after its supper is its own line.
alter table public.meal_plan drop constraint meal_plan_household_id_day_saved_recipe_id_key;
alter table public.meal_plan add constraint meal_plan_household_day_meal_recipe_key unique (household_id, day, meal, saved_recipe_id);

-- null: kept until unsaved. A day: made by the week plan generator, removed after that day
-- unless starred (starring keeps it; the app clears the mark).
alter table public.saved_recipes add column planned_until date;
grant insert (planned_until) on public.saved_recipes to authenticated;
grant update (planned_until) on public.saved_recipes to authenticated;

-- Each morning: generated recipes whose day has passed, unless starred.
select cron.schedule('purge-planned-recipes', '44 8 * * *',
  $$delete from public.saved_recipes where planned_until < (now() at time zone 'America/Toronto')::date and not starred$$);
