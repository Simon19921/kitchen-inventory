-- A mistake between "used up" and "thrown out" can be corrected (owner request 2026-12-31).
--
-- While a removed item is still kept (7 days), a member who may change the inventory can change
-- its reason from one to the other: the count moves from one to the other, in the month the removal
-- was counted in (as Undo does). A reason still can't be given to an item removed without one, nor
-- taken away: an item removed without a reason stays uncounted.
--
-- So that the count and the date of a removal always agree, the date is the server's when the item
-- is removed (the phone's clock could put it in another month), and it can't change afterwards
-- (a correction could otherwise move counts into any month). The client never changed it anyway.

create or replace function public.count_food_outcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date;
begin
  if old.deleted_at is null and new.deleted_at is not null then
    -- Removed: counted when a reason is given, in the month of its date.
    new.deleted_at := now();
    if new.removed_as is null then
      return new;
    end if;
    v_month := date_trunc('month', now() at time zone 'America/Toronto')::date;
    insert into public.food_outcomes as f (household_id, month, used, thrown)
    values (new.household_id, v_month, (new.removed_as = 'used')::int, (new.removed_as = 'thrown')::int)
    on conflict (household_id, month) do update
      set used = f.used + excluded.used, thrown = f.thrown + excluded.thrown;
  elsif old.deleted_at is not null and new.deleted_at is null then
    -- Put back (Undo): no longer counted, in the month it was counted in.
    if old.removed_as is not null then
      v_month := date_trunc('month', old.deleted_at at time zone 'America/Toronto')::date;
      update public.food_outcomes f
        set used = greatest(f.used - (old.removed_as = 'used')::int, 0),
            thrown = greatest(f.thrown - (old.removed_as = 'thrown')::int, 0)
        where f.household_id = old.household_id and f.month = v_month;
    end if;
    new.removed_as := null;
  elsif new.deleted_at is not null then
    -- Already removed: its date stays the one it was counted with.
    new.deleted_at := old.deleted_at;
    if old.removed_as is not null and new.removed_as is not null and new.removed_as <> old.removed_as then
      -- The other reason: corrected. The count moves in the month it was counted in, like Undo.
      v_month := date_trunc('month', old.deleted_at at time zone 'America/Toronto')::date;
      update public.food_outcomes f
        set used = greatest(f.used + (new.removed_as = 'used')::int - (old.removed_as = 'used')::int, 0),
            thrown = greatest(f.thrown + (new.removed_as = 'thrown')::int - (old.removed_as = 'thrown')::int, 0)
        where f.household_id = old.household_id and f.month = v_month;
    else
      -- A reason can't be given or taken away afterwards.
      new.removed_as := old.removed_as;
    end if;
  elsif new.removed_as is not null then
    -- A current item has no reason.
    new.removed_as := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.count_food_outcome() from public, anon, authenticated;
