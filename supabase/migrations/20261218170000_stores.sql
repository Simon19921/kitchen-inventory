-- M8: the household's grocery stores (Spec section 7, Settings "stores (list with addresses)").
-- Names, addresses and websites only: prices are never stored here (they stay on each phone).

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Which chain, for the price source; 'other' for any other store.
  banner text not null default 'other' check (banner in ('metro', 'superc', 'maxi', 'iga', 'other')),
  name text not null check (char_length(name) between 1 and 60),
  address text check (char_length(address) <= 200),
  -- The store's website, opened from the price screen to check the flyer by hand.
  website text check (website ~ '^https://[^\s]+$' and char_length(website) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  unique (household_id, name)
);
create index stores_created_by_idx on public.stores (created_by);

alter table public.stores enable row level security;
create policy "stores: members read" on public.stores for select to authenticated
  using (public.is_household_member(household_id));
create policy "stores: members add" on public.stores for insert to authenticated
  with check (public.is_household_member(household_id));
create policy "stores: members edit" on public.stores for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "stores: members remove" on public.stores for delete to authenticated
  using (public.is_household_member(household_id));
revoke all on public.stores from anon, authenticated;
grant select, delete on public.stores to authenticated;
grant insert (household_id, banner, name, address, website) on public.stores to authenticated;
grant update (name, address, website) on public.stores to authenticated;

-- At most 10 stores per household.
create function public.limit_stores()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.stores s where s.household_id = new.household_id) >= 10 then
    raise exception 'too_many_stores' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_stores() from public, anon, authenticated;
create trigger stores_limit before insert on public.stores
  for each row execute function public.limit_stores();

-- The four stores of the plan, for every household (new ones get them too).
create function public.add_default_stores()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.stores (household_id, banner, name, website, created_by)
  values
    (new.id, 'metro', 'Metro', 'https://www.metro.ca', null),
    (new.id, 'superc', 'Super C', 'https://www.superc.ca', null),
    (new.id, 'maxi', 'Maxi', 'https://www.maxi.ca', null),
    (new.id, 'iga', 'IGA', 'https://www.iga.net', null)
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.add_default_stores() from public, anon, authenticated;
create trigger households_default_stores after insert on public.households
  for each row execute function public.add_default_stores();

-- Existing households: the same four, with the owner's nearest Metro
-- (its address was set on the hosted database only, not in this public file). The others' addresses are added in the app.
insert into public.stores (household_id, banner, name, address, website, created_by)
select h.id, s.banner, s.name, s.address, s.website, null
from public.households h
cross join (values
  ('metro', 'Metro', null, 'https://www.metro.ca'),
  ('superc', 'Super C', null, 'https://www.superc.ca'),
  ('maxi', 'Maxi', null, 'https://www.maxi.ca'),
  ('iga', 'IGA', null, 'https://www.iga.net')
) as s (banner, name, address, website)
on conflict do nothing;
