-- Foods the household doesn't like (owner request 2026-12-22): a matter of taste, not an allergy.
-- Recipe suggestions leave them out, unless someone asks for one.
create table public.disliked_foods (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  -- Lowercase name without accents or punctuation, made by the app: the same food only once.
  name_key text not null check (char_length(name_key) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (household_id, name_key)
);

-- Like hidden recipes: every member (the "Recipes and list" level too).
alter table public.disliked_foods enable row level security;
create policy "disliked_foods: members read" on public.disliked_foods for select to authenticated
  using (public.is_household_member(household_id));
create policy "disliked_foods: members add" on public.disliked_foods for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "disliked_foods: members remove" on public.disliked_foods for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.disliked_foods from anon, authenticated;
grant select, delete on public.disliked_foods to authenticated;
grant insert (household_id, name, name_key) on public.disliked_foods to authenticated;
