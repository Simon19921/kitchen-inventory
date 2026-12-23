-- One package opened out of several (evening round 2026-12-23): one fewer closed, and the opened one
-- as its own item. In one step, so that a lost connection can neither lose a package nor add one.
--
-- The app chooses the opened item's id. The same id again is a second try of something already done:
-- nothing more is taken, and what was changed in the form since is saved.
-- Runs with the caller's own rights: the inventory's row rules, column rights and limits apply.

create function public.open_one(p_item_id uuid, p_new_id uuid, p_rest jsonb, p_opened jsonb)
returns setof public.inventory_items
language plpgsql
security invoker
set search_path = ''
as $$
declare
  rest public.inventory_items;
  one public.inventory_items;
  home uuid;
  again boolean;
begin
  -- Locked: two tries at the same time wait for each other.
  select * into rest from public.inventory_items i where i.id = p_item_id and i.deleted_at is null for update;
  if not found or p_new_id = p_item_id then
    raise exception 'item_gone';
  end if;
  home := rest.household_id;
  again := exists (select 1 from public.inventory_items i where i.id = p_new_id and i.household_id = home);

  -- Only the columns named below are saved, whatever else is sent; the household is never the sent one.
  rest := jsonb_populate_record(rest, p_rest);
  one := jsonb_populate_record(null::public.inventory_items, p_opened);
  if not again or p_rest ? 'quantity' then
    rest.quantity := rest.quantity - 1;
  end if;
  -- A second try that takes nothing is fine with whatever is left by now.
  if (not again or p_rest ? 'quantity') and (rest.quantity is null or rest.quantity < 1) then
    raise exception 'not_several';
  end if;

  update public.inventory_items i
  set name = rest.name, canonical_name = rest.canonical_name, category = rest.category, quantity = rest.quantity,
      unit = rest.unit, expires_on = rest.expires_on, expiry_estimated = rest.expiry_estimated
  where i.id = p_item_id;

  if again then
    -- Its amount stays: someone may have used some since.
    update public.inventory_items i
    set name = one.name, canonical_name = one.canonical_name, category = one.category, unit = one.unit,
        location = one.location, expires_on = one.expires_on, expiry_estimated = one.expiry_estimated, opened_on = one.opened_on
    where i.id = p_new_id and i.deleted_at is null;
  else
    insert into public.inventory_items
      (id, household_id, name, canonical_name, category, quantity, unit, location, expires_on, expiry_estimated, opened_on, added_at)
    values
      (p_new_id, home, one.name, one.canonical_name, one.category, 1, one.unit, one.location,
       one.expires_on, coalesce(one.expiry_estimated, false), one.opened_on, coalesce(one.added_at, now()));
  end if;

  return query select * from public.inventory_items i where i.id in (p_item_id, p_new_id) and i.deleted_at is null;
end;
$$;

revoke execute on function public.open_one(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.open_one(uuid, uuid, jsonb, jsonb) to authenticated;
