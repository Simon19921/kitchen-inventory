-- M9: "delete household data" (Spec section 11: Privacy Settings becomes the privacy notice plus
-- delete household data). The owner deletes the household and everything in it (inventory, lists,
-- recipes, stores, invitations, AI counts: all cascade). Members stay signed in, with no household.
-- The household's name must be typed again, checked here too, so a slip can't delete it.

create function public.delete_household(p_confirm_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household public.households;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select h.* into v_household
  from public.households h
  join public.household_members m on m.household_id = h.id
  where m.user_id = v_uid and m.role = 'owner';
  if v_household.id is null then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if lower(btrim(coalesce(p_confirm_name, ''))) <> lower(btrim(v_household.name)) then
    raise exception 'wrong_name' using errcode = 'P0001';
  end if;
  delete from public.households where id = v_household.id;
end;
$$;

revoke execute on function public.delete_household(text) from public, anon, authenticated;
grant execute on function public.delete_household(text) to authenticated;
