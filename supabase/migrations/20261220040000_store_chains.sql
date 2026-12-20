-- More chains for Price Check (owner request 2026-12-20, docs/PRICES.md): GroceryPulse reads the
-- prices of Provigo, Giant Tiger, Wholesale Club and Voilà in Montréal (Giant Tiger and Wholesale
-- Club in Québec City too). A store's chain picks its online price source; members can now set
-- it when adding a store and change it later. Still no prices in this table.
alter table public.stores drop constraint stores_banner_check;
alter table public.stores add constraint stores_banner_check
  check (banner in ('metro', 'superc', 'maxi', 'iga', 'provigo', 'gianttiger', 'wholesaleclub', 'voila', 'other'));
grant update (banner) on public.stores to authenticated;
