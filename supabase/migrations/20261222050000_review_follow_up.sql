-- Follow-up to the review of 2026-12-22.

-- 1. Someone who leaves by themselves without having been able to read the invitation code (a
--    member or a guest) no longer ends an invitation meant for somebody else: only an owner or
--    manager leaving, someone being removed, or a manager going down a level does.
create or replace function private.end_waiting_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'DELETE' and (old.role in ('owner', 'manager') or old.user_id is distinct from (select auth.uid())))
     or (tg_op = 'UPDATE' and old.role in ('owner', 'manager') and new.role not in ('owner', 'manager')) then
    delete from public.invite_codes
    where household_id = old.household_id and kind = 'join' and not used;
  end if;
  return null;
end;
$$;

-- 2. The week plan's limit of 40 counted the past week too: three meals a day filled it.
create or replace function public.check_meal_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Toronto')::date;
begin
  if new.day < v_today - 1 or new.day > v_today + 13 then
    raise exception 'plan_day' using errcode = 'P0001';
  end if;
  if (select count(*) from public.meal_plan p where p.household_id = new.household_id and p.day >= v_today - 1) >= 40 then
    raise exception 'plan_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
