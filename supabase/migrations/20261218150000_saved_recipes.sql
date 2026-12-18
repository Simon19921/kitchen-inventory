-- M7: saved and favorite recipes, shared by the household (Spec section 5 feature 6, Phase 2
-- "Saved recipes"). A recipe card the household keeps: from a suggestion, or from a page a
-- member shared (with its real link). Starred = favorite.

create table public.saved_recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  -- Lowercase title without accents or punctuation, made by the app: one save per recipe.
  title_key text not null check (char_length(title_key) between 1 and 200),
  -- The card as the app shows it (meal, time, difficulty, servings, ingredients, steps).
  recipe jsonb not null check (jsonb_typeof(recipe) = 'object' and pg_column_size(recipe) < 30000),
  -- Only for a recipe read from a page a member shared: the site's address and the page.
  source_site text check (char_length(source_site) between 1 and 100),
  source_url text check (char_length(source_url) <= 2000 and source_url ~ '^https://[^\s]+$'),
  starred boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check ((source_site is null) = (source_url is null)),
  unique (household_id, title_key)
);
create index saved_recipes_household_idx on public.saved_recipes (household_id, starred desc, created_at desc);
create index saved_recipes_created_by_idx on public.saved_recipes (created_by);
create index saved_recipes_updated_by_idx on public.saved_recipes (updated_by);

create function public.touch_saved_recipe()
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
revoke execute on function public.touch_saved_recipe() from public, anon, authenticated;
create trigger saved_recipes_touch before insert or update on public.saved_recipes
  for each row execute function public.touch_saved_recipe();

-- At most 200 saved recipes per household. A recipe already saved is not counted again: saving it
-- once more (to add the star, "on conflict") must still work when the list is full.
create function public.limit_saved_recipes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.saved_recipes r where r.household_id = new.household_id and r.title_key = new.title_key) then
    return new;
  end if;
  if (select count(*) from public.saved_recipes r where r.household_id = new.household_id) >= 200 then
    raise exception 'saved_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_saved_recipes() from public, anon, authenticated;
create trigger saved_recipes_limit before insert on public.saved_recipes
  for each row execute function public.limit_saved_recipes();

alter table public.saved_recipes enable row level security;
create policy "saved_recipes: members read" on public.saved_recipes for select to authenticated
  using (public.is_household_member(household_id));
create policy "saved_recipes: members save" on public.saved_recipes for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "saved_recipes: members star" on public.saved_recipes for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "saved_recipes: members remove" on public.saved_recipes for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.saved_recipes from anon, authenticated;
grant select, delete on public.saved_recipes to authenticated;
grant insert (household_id, title, title_key, recipe, source_site, source_url, starred) on public.saved_recipes to authenticated;
grant update (starred) on public.saved_recipes to authenticated;
