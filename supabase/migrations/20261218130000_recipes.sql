-- M5: recipes. Suggestions kept for the day and shared by the household (owner choice
-- 2026-12-18), hidden recipes, the household's recipe sites, the basic shopping list, and the
-- daily limits for recipe requests and web searches (Grounding with Google Search).
--
-- Recipes found with Google Search are never stored here (Google's terms): only recipes the AI
-- wrote itself are kept in recipe_suggestions.

-- ---- Recipe sites (owner request 2026-12-18: editable in the app) -------------------------

create table public.recipe_sites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  -- Bare lowercase host, no scheme or path: "ricardocuisine.com".
  domain text not null check (domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and char_length(domain) <= 100),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  unique (household_id, domain)
);
create index recipe_sites_created_by_idx on public.recipe_sites (created_by);

alter table public.recipe_sites enable row level security;
create policy "recipe_sites: members read" on public.recipe_sites for select to authenticated
  using (public.is_household_member(household_id));
create policy "recipe_sites: members add" on public.recipe_sites for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "recipe_sites: members remove" on public.recipe_sites for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.recipe_sites from anon, authenticated;
grant select, delete on public.recipe_sites to authenticated;
grant insert (household_id, name, domain) on public.recipe_sites to authenticated;

-- At most 20 sites per household.
create function public.limit_recipe_sites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.recipe_sites s where s.household_id = new.household_id) >= 20 then
    raise exception 'too_many_sites' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_recipe_sites() from public, anon, authenticated;
create trigger recipe_sites_limit before insert on public.recipe_sites
  for each row execute function public.limit_recipe_sites();

-- The owner's four sites, for every household (new ones get them too).
create function public.add_default_recipe_sites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.recipe_sites (household_id, name, domain, created_by)
  values
    (new.id, 'Ricardo', 'ricardocuisine.com', null),
    (new.id, 'Trois fois par jour', 'troisfoisparjour.com', null),
    (new.id, 'Coup de Pouce', 'coupdepouce.com', null),
    (new.id, 'Allrecipes', 'allrecipes.com', null)
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.add_default_recipe_sites() from public, anon, authenticated;
create trigger households_default_recipe_sites after insert on public.households
  for each row execute function public.add_default_recipe_sites();

insert into public.recipe_sites (household_id, name, domain, created_by)
select h.id, s.name, s.domain, null
from public.households h
cross join (values
  ('Ricardo', 'ricardocuisine.com'),
  ('Trois fois par jour', 'troisfoisparjour.com'),
  ('Coup de Pouce', 'coupdepouce.com'),
  ('Allrecipes', 'allrecipes.com')
) as s (name, domain)
on conflict do nothing;

-- ---- Hidden recipes ("Don't suggest again") ---------------------------------------------

create table public.hidden_recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  -- Lowercase title without accents or punctuation, made by the app; used to filter in code.
  title_key text not null check (char_length(title_key) between 1 and 200),
  hidden_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (household_id, title_key)
);
create index hidden_recipes_household_created_idx on public.hidden_recipes (household_id, created_at desc);
create index hidden_recipes_hidden_by_idx on public.hidden_recipes (hidden_by);

alter table public.hidden_recipes enable row level security;
create policy "hidden_recipes: members read" on public.hidden_recipes for select to authenticated
  using (public.is_household_member(household_id));
create policy "hidden_recipes: members hide" on public.hidden_recipes for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "hidden_recipes: members undo" on public.hidden_recipes for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.hidden_recipes from anon, authenticated;
grant select, delete on public.hidden_recipes to authenticated;
grant insert (household_id, title, title_key) on public.hidden_recipes to authenticated;

-- ---- Suggestions kept for the day ---------------------------------------------------------

-- One row per household and kind of request ("default:supper", "prompt:quick:supper", with the
-- filters when they were sent): the latest answer. Written and read by the suggest-recipes
-- function acting as the member (RLS applies).
create table public.recipe_suggestions (
  household_id uuid not null references public.households (id) on delete cascade,
  cache_key text not null check (char_length(cache_key) between 1 and 200),
  -- Calendar day in Québec time; an answer from another day is not used.
  day date not null,
  language text not null check (language in ('en', 'fr-CA')),
  recipes jsonb not null check (jsonb_typeof(recipes) = 'array' and pg_column_size(recipes) < 100000),
  -- The inventory when the answer was made, to tell when it has changed a lot.
  inventory_ids uuid[] not null default '{}' check (cardinality(inventory_ids) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  primary key (household_id, cache_key)
);
create index recipe_suggestions_created_by_idx on public.recipe_suggestions (created_by);

alter table public.recipe_suggestions enable row level security;
create policy "recipe_suggestions: members read" on public.recipe_suggestions for select to authenticated
  using (public.is_household_member(household_id));
create policy "recipe_suggestions: members write" on public.recipe_suggestions for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "recipe_suggestions: members replace" on public.recipe_suggestions for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.recipe_suggestions from anon, authenticated;
grant select on public.recipe_suggestions to authenticated;
grant insert (household_id, cache_key, day, language, recipes, inventory_ids) on public.recipe_suggestions to authenticated;
-- An upsert writes every column; the policy keeps rows in the member's household.
grant update (household_id, cache_key, day, language, recipes, inventory_ids) on public.recipe_suggestions to authenticated;

-- ---- Shopping list (basic; M7 adds grouping and the rest) --------------------------------

create table public.shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  quantity text check (char_length(quantity) <= 40),
  -- The recipe it was added for, if any.
  recipe_title text check (char_length(recipe_title) <= 200),
  checked boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  -- Soft delete, as for inventory items, so the removal reaches the other members live.
  deleted_at timestamptz
);
create index shopping_list_items_household_live_idx on public.shopping_list_items (household_id, created_at)
  where deleted_at is null;
create index shopping_list_items_created_by_idx on public.shopping_list_items (created_by);
create index shopping_list_items_updated_by_idx on public.shopping_list_items (updated_by);

create function public.touch_shopping_list_item()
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
revoke execute on function public.touch_shopping_list_item() from public, anon, authenticated;
create trigger shopping_list_items_touch before insert or update on public.shopping_list_items
  for each row execute function public.touch_shopping_list_item();

-- At most 300 items on a list.
create function public.limit_shopping_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.shopping_list_items i
      where i.household_id = new.household_id and i.deleted_at is null) >= 300 then
    raise exception 'list_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_shopping_list() from public, anon, authenticated;
create trigger shopping_list_items_limit before insert on public.shopping_list_items
  for each row execute function public.limit_shopping_list();

alter table public.shopping_list_items enable row level security;
create policy "shopping_list_items: members read" on public.shopping_list_items for select to authenticated
  using (public.is_household_member(household_id));
create policy "shopping_list_items: members add" on public.shopping_list_items for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "shopping_list_items: members change" on public.shopping_list_items for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.shopping_list_items from anon, authenticated;
grant select on public.shopping_list_items to authenticated;
grant insert (id, household_id, name, quantity, recipe_title, checked) on public.shopping_list_items to authenticated;
grant update (name, quantity, checked, deleted_at) on public.shopping_list_items to authenticated;

alter publication supabase_realtime add table public.shopping_list_items;

-- ---- Daily limits: recipe requests and web searches ---------------------------------------

alter table public.ai_usage drop constraint ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('photo', 'text', 'recipe', 'search'));

create or replace function public.use_ai_quota(p_kind text, p_amount integer default 1)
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
  select household_id into v_household_id
  from public.household_members where user_id = (select auth.uid());
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

  insert into public.ai_usage as u (household_id, day, kind, count)
  values (v_household_id, (now() at time zone 'America/Toronto')::date, p_kind, p_amount)
  on conflict (household_id, day, kind) do update set count = u.count + p_amount
  returning u.count into v_count;
  return v_count;
end;
$$;

-- Google allows about 20 grounded requests a day for the whole project (all households, and
-- the AI eval), counted from midnight Pacific time. Kept out of the API (private schema).
create table private.web_search_usage (
  day date primary key,
  count integer not null default 0 check (count >= 0)
);
revoke all on private.web_search_usage from public, anon, authenticated;

-- One web search for the caller's household, if both its own share and the project's daily
-- total allow it. Returns false (and counts nothing) when either is used up.
create function public.use_web_search(p_household_limit integer, p_project_limit integer)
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
  select household_id into v_household_id
  from public.household_members where user_id = (select auth.uid());
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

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
revoke execute on function public.use_web_search(integer, integer) from public, anon, authenticated;
grant execute on function public.use_web_search(integer, integer) to authenticated;

-- Gives a search back after Google failed to answer (server only).
create function public.refund_web_search(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_usage u set count = greatest(u.count - 1, 0)
  where u.household_id = (select m.household_id from public.household_members m where m.user_id = p_user_id)
    and u.day = (now() at time zone 'America/Toronto')::date
    and u.kind = 'search';
  update private.web_search_usage w set count = greatest(w.count - 1, 0)
  where w.day = (now() at time zone 'America/Los_Angeles')::date;
end;
$$;
revoke execute on function public.refund_web_search(uuid) from public, anon, authenticated;
grant execute on function public.refund_web_search(uuid) to service_role;

-- refund_ai_quota also serves recipe requests ('recipe' kind): unchanged.
