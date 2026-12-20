-- Stores become the chains the household compares (owner request 2026-12-20: "Remove the
-- addresses of grocery stores. Just allow to choose which brand to check from the ones that we
-- have prices from"; docs/PRICES.md). The chains: Metro and Super C (prices from flyers, receipts
-- and typing), and Maxi, IGA, Provigo, Giant Tiger, Wholesale Club and Voilà (also GroceryPulse's
-- online prices). One row per chain; no addresses, no other stores. Still no prices here.

-- Stores that aren't one of the chains go, and a chain's extra copies (the oldest stays).
delete from public.stores where banner = 'other';
delete from public.stores s
  using public.stores t
  where s.household_id = t.household_id and s.banner = t.banner
    and (t.created_at, t.id) < (s.created_at, s.id);

alter table public.stores drop column address;
alter table public.stores drop constraint stores_banner_check;
alter table public.stores alter column banner drop default;
alter table public.stores add constraint stores_banner_check
  check (banner in ('metro', 'superc', 'maxi', 'iga', 'provigo', 'gianttiger', 'wholesaleclub', 'voila'));
alter table public.stores add constraint stores_one_per_chain unique (household_id, banner);
-- The name follows the chain (below), so the chain is what must be unique.
alter table public.stores drop constraint stores_household_id_name_key;

-- A chain is ticked (added) or unticked (removed); nothing is edited.
revoke update on public.stores from authenticated;
drop policy "stores: managers edit" on public.stores;

-- The chain's name and website come from the chain, whatever the app sends.
create function public.store_chain_details()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select c.name, c.website into new.name, new.website
  from (values
    ('metro', 'Metro', 'https://www.metro.ca'),
    ('superc', 'Super C', 'https://www.superc.ca'),
    ('maxi', 'Maxi', 'https://www.maxi.ca'),
    ('iga', 'IGA', 'https://www.iga.net'),
    ('provigo', 'Provigo', 'https://www.provigo.ca'),
    ('gianttiger', 'Giant Tiger', 'https://www.gianttiger.com'),
    ('wholesaleclub', 'Wholesale Club', 'https://www.wholesaleclub.ca'),
    ('voila', 'Voilà', 'https://voila.ca')
  ) as c (banner, name, website)
  where c.banner = new.banner;
  return new;
end;
$$;
revoke execute on function public.store_chain_details() from public, anon, authenticated;
create trigger stores_chain_details before insert or update on public.stores
  for each row execute function public.store_chain_details();
-- Existing rows get their chain's name and website (a renamed "Metro Est" becomes "Metro").
update public.stores set banner = banner;
