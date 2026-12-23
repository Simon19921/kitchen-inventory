-- Foods that count only under their own name (owner request 2026-12-23): "Pain fesse" is not
-- counted as "Pain" on the shopping list. Kept by name, so it still holds the next time one is bought.
create table public.exact_foods (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  -- Lowercase name without accents or punctuation, made by the app: the same food only once.
  name_key text not null check (char_length(name_key) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (household_id, name_key)
);

-- Like disliked foods: every member (the "Recipes and list" level too).
alter table public.exact_foods enable row level security;
create policy "exact_foods: members read" on public.exact_foods for select to authenticated
  using (public.is_household_member(household_id));
create policy "exact_foods: members add" on public.exact_foods for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "exact_foods: members remove" on public.exact_foods for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.exact_foods from anon, authenticated;
grant select, delete on public.exact_foods to authenticated;
grant insert (household_id, name, name_key) on public.exact_foods to authenticated;

-- Far above real use: it only stops a changed app from filling the free database.
create function public.limit_exact_foods()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.exact_foods e where e.household_id = new.household_id) >= 200 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_exact_foods() from public, anon, authenticated;
create trigger exact_foods_limit before insert on public.exact_foods
  for each row execute function public.limit_exact_foods();
