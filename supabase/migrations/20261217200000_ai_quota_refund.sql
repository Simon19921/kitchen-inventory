-- M3 review fix: an AI request that failed (AI busy, unavailable or unreadable) gives the
-- household its request back, so a bad hour at Google does not use up the day's limit.
-- Only the Edge Functions can call this, with the project's secret key: a member calling it
-- could otherwise reset their own count.

create function public.refund_ai_quota(p_user_id uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_usage u
  set count = greatest(u.count - 1, 0)
  where u.household_id = (select m.household_id from public.household_members m where m.user_id = p_user_id)
    and u.day = (now() at time zone 'America/Toronto')::date
    and u.kind = p_kind;
end;
$$;

revoke execute on function public.refund_ai_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.refund_ai_quota(uuid, text) to service_role;
