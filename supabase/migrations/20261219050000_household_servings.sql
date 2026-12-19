-- The household's usual number of portions (owner request 2026-12-19): recipe cards open scaled
-- to it. Null: each recipe shows the servings it came with. Same range as the card's stepper.

alter table public.households
  add column default_servings smallint check (default_servings between 1 and 24);

-- Managers change it, like the diet (the update policy already limits rows to managers).
grant update (default_servings) on public.households to authenticated;
