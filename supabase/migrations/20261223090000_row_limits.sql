-- Limits on how many rows a household can keep, where only the app had one (security round
-- 2026-12-23). Far above real use: they only stop a changed app from filling the free database,
-- which every household shares.

-- 40 foods in the app (apps/web/src/lib/dislikes.ts); two phones adding at once may pass it a little.
create function public.limit_disliked_foods()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.disliked_foods d where d.household_id = new.household_id) >= 100 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_disliked_foods() from public, anon, authenticated;
create trigger disliked_foods_limit before insert on public.disliked_foods
  for each row execute function public.limit_disliked_foods();

create function public.limit_hidden_recipes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.hidden_recipes h where h.household_id = new.household_id) >= 2000 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_hidden_recipes() from public, anon, authenticated;
create trigger hidden_recipes_limit before insert on public.hidden_recipes
  for each row execute function public.limit_hidden_recipes();

-- Kept answers are only a cache: past 300, the oldest make room instead of an error.
create function public.limit_recipe_suggestions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.recipe_suggestions s where s.household_id = new.household_id and s.cache_key = new.cache_key) then
    return new;
  end if;
  -- One at a time per household: requests sent together would each make room for one only.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recipe_suggestions:' || new.household_id::text, 0));
  delete from public.recipe_suggestions s
  where s.household_id = new.household_id
    and s.cache_key in (
      select o.cache_key from public.recipe_suggestions o
      where o.household_id = new.household_id
      order by o.day desc, o.created_at desc, o.cache_key offset 299
    );
  return new;
end;
$$;
revoke execute on function public.limit_recipe_suggestions() from public, anon, authenticated;
create trigger recipe_suggestions_limit before insert on public.recipe_suggestions
  for each row execute function public.limit_recipe_suggestions();

-- Removed items count too: they stay 7 days (purge_old_rows), and adding then removing must not
-- get around the limit.
create index inventory_items_household_idx on public.inventory_items (household_id);
create function public.limit_inventory_items()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.inventory_items i where i.household_id = new.household_id) >= 5000 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_inventory_items() from public, anon, authenticated;
create trigger inventory_items_limit before insert on public.inventory_items
  for each row execute function public.limit_inventory_items();
