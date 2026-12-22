-- The day a food's package was opened (owner request 2026-12-22): the app then estimates how long
-- it still keeps, never later than before. Set in the item form or by "½ left". The inventory's
-- existing row rules apply: only members who may change the inventory can set or clear it.

alter table public.inventory_items
  add column opened_on date;
comment on column public.inventory_items.opened_on is
  'The day the package was opened, or null when it is not opened (or not said).';
grant insert (opened_on), update (opened_on) on public.inventory_items to authenticated;
