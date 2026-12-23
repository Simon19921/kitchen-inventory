-- Food opened, then frozen: the days it had left that day (owner decision 2026-12-23), so that once
-- thawed it has only those. Set by the app with the expiry date. The inventory's existing row rules
-- apply: only members who may change the inventory can set or clear it.

alter table public.inventory_items
  add column days_left integer constraint days_left_range check (days_left between -10000 and 10000);
comment on column public.inventory_items.days_left is
  'For opened food frozen since: the days it had left when frozen (below 0: past its date), else null.';
grant insert (days_left), update (days_left) on public.inventory_items to authenticated;
