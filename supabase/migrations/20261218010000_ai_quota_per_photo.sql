-- The photo limit counts photos, not requests (owner decision 2026-12-18): the app now sends
-- each photo on its own, and a request may still carry up to 4 photos. Both functions take an
-- amount (1 to 4, default 1), so callers that send none keep working.

drop function public.use_ai_quota(text);
drop function public.refund_ai_quota(uuid, text);

create function public.use_ai_quota(p_kind text, p_amount integer default 1)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_kind not in ('photo', 'text') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 4 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  select household_id into v_household_id
  from public.household_members where user_id = (select auth.uid());
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

  insert into public.ai_usage as u (household_id, day, kind, count)
  values (v_household_id, (now() at time zone 'America/Toronto')::date, p_kind, p_amount)
  on conflict (household_id, day, kind) do update set count = u.count + p_amount
  returning u.count into v_count;
  return v_count;
end;
$$;

revoke execute on function public.use_ai_quota(text, integer) from public, anon, authenticated;
grant execute on function public.use_ai_quota(text, integer) to authenticated;

create function public.refund_ai_quota(p_user_id uuid, p_kind text, p_amount integer default 1)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_amount is null or p_amount < 1 or p_amount > 4 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  update public.ai_usage u
  set count = greatest(u.count - p_amount, 0)
  where u.household_id = (select m.household_id from public.household_members m where m.user_id = p_user_id)
    and u.day = (now() at time zone 'America/Toronto')::date
    and u.kind = p_kind;
end;
$$;

revoke execute on function public.refund_ai_quota(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.refund_ai_quota(uuid, text, integer) to service_role;
