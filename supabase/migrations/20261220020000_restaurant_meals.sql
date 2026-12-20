-- Restaurant mode (owner answers 2026-12-20, docs/PLANS-LEFTOVERS.md part 3): a meal of the week
-- plan can be a restaurant or takeout instead of a recipe, with an optional name ("Sushi place").
-- Such a line has no recipe, is never leftovers, and is held once per day and meal. The week plan
-- generator counts it as taken. Nothing else about the outing is kept (no address, no bill).

alter table public.meal_plan
  alter column saved_recipe_id drop not null,
  add column restaurant boolean not null default false,
  add column name text check (name is null or char_length(btrim(name)) between 1 and 60),
  add constraint meal_plan_recipe_or_restaurant check (
    case when restaurant then saved_recipe_id is null and not leftovers
    else saved_recipe_id is not null and name is null end
  );

create unique index meal_plan_restaurant_key on public.meal_plan (household_id, day, meal) where restaurant;

grant insert (restaurant, name) on public.meal_plan to authenticated;
