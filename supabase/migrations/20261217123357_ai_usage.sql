-- M3: per-household daily count of AI requests.
--
-- The Gemini free tier is one quota for the whole project (all households), so the Edge
-- Functions cap each household per day. The functions call use_ai_quota() with the caller's
-- own token before every AI request and refuse when the returned count is over their limit.
-- The limits live in the functions (supabase/functions/_shared/limits.ts).

create table public.ai_usage (
  household_id uuid not null references public.households (id) on delete cascade,
  -- Calendar day in Québec time.
  day date not null,
  kind text not null check (kind in ('photo', 'text')),
  count integer not null default 0 check (count >= 0),
  primary key (household_id, day, kind)
);

alter table public.ai_usage enable row level security;

create policy "ai_usage: members read"
  on public.ai_usage for select to authenticated
  using (public.is_household_member(household_id));

revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;

-- Adds one request for the caller's household and returns the day's new total.
-- Only ever increases the caller's own count, so calling it directly gains nothing.
create function public.use_ai_quota(p_kind text)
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
  select household_id into v_household_id
  from public.household_members where user_id = (select auth.uid());
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

  insert into public.ai_usage as u (household_id, day, kind, count)
  values (v_household_id, (now() at time zone 'America/Toronto')::date, p_kind, 1)
  on conflict (household_id, day, kind) do update set count = u.count + 1
  returning u.count into v_count;
  return v_count;
end;
$$;

revoke execute on function public.use_ai_quota(text) from public, anon, authenticated;
grant execute on function public.use_ai_quota(text) to authenticated;
