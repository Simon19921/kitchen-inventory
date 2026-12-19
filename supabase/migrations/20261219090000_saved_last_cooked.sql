-- "It's been a while" (owner request 2026-12-19: "add a recipe we like doing in general so it
-- suggests it from time to time"): when a saved recipe was last made, from "I made it". Pinned
-- favorites that were made lately step aside for the others. The date is always the server's
-- time: a member can mark a recipe made, not choose when.
alter table public.saved_recipes add column last_cooked_at timestamptz;
grant update (last_cooked_at) on public.saved_recipes to authenticated;

create or replace function public.touch_saved_recipe()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  if tg_op = 'INSERT' then
    new.last_cooked_at := null;
  elsif new.last_cooked_at is distinct from old.last_cooked_at then
    -- Any change means "made now"; it can't be cleared or set to another time.
    new.last_cooked_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.touch_saved_recipe() from public, anon, authenticated;
