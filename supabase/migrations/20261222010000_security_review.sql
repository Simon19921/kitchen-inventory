-- Fixes from the review of 2026-12-22.

-- 1. A household's invitation code: only for those who may invite (owner and managers).
--    Before, any member could read it, leave, and come back with the "member" level.
drop policy "invite_codes: members read" on public.invite_codes;
create policy "invite_codes: managers read"
  on public.invite_codes for select to authenticated
  using (public.can_manage_household(household_id));

-- Removing someone also ends the invitation that is waiting: they may know its code. The same
-- when a manager goes down a level (a trigger, so that every way of changing a level counts).
create function private.end_waiting_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or (old.role in ('owner', 'manager') and new.role not in ('owner', 'manager')) then
    delete from public.invite_codes
    where household_id = old.household_id and kind = 'join' and not used;
  end if;
  return null;
end;
$$;
revoke execute on function private.end_waiting_invitation() from public, anon, authenticated;
create trigger end_waiting_invitation
  after delete or update of role on public.household_members
  for each row execute function private.end_waiting_invitation();

-- 2. AI requests are also counted per person, kept when a household is deleted: making a new
--    household again and again gave a new day's requests each time. A person may use twice one
--    household's share (for those in several households).
create table private.ai_usage_by_person (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null,
  count integer not null check (count >= 0),
  primary key (user_id, day, kind)
);
alter table private.ai_usage_by_person enable row level security;
revoke all on private.ai_usage_by_person from public, anon, authenticated;

create or replace function public.use_ai_quota(p_kind text, p_amount integer default 1, p_household_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_day date := (now() at time zone 'America/Toronto')::date;
  v_household_id uuid;
  v_count integer;
  v_mine integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_kind not in ('photo', 'text', 'recipe') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 4 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  v_household_id := public.member_household(v_uid, p_household_id);
  if p_kind in ('photo', 'text') and not public.can_edit_inventory(v_household_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  insert into public.ai_usage as u (household_id, day, kind, count)
  values (v_household_id, v_day, p_kind, p_amount)
  on conflict (household_id, day, kind) do update set count = u.count + p_amount
  returning u.count into v_count;

  delete from private.ai_usage_by_person where user_id = v_uid and day < v_day - 7;
  insert into private.ai_usage_by_person as m (user_id, day, kind, count)
  values (v_uid, v_day, p_kind, p_amount)
  on conflict (user_id, day, kind) do update set count = m.count + p_amount
  returning m.count into v_mine;

  -- The functions compare this with the household's limit: half the person's own count, rounded
  -- up, only passes the household's count for someone who used several households today.
  return greatest(v_count, (v_mine + 1) / 2);
end;
$$;

create or replace function public.refund_ai_quota(p_user_id uuid, p_kind text, p_amount integer default 1, p_household_id uuid default null)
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
  where u.household_id = public.member_household(p_user_id, p_household_id)
    and u.day = (now() at time zone 'America/Toronto')::date
    and u.kind = p_kind;
  update private.ai_usage_by_person m
  set count = greatest(m.count - p_amount, 0)
  where m.user_id = p_user_id
    and m.day = (now() at time zone 'America/Toronto')::date
    and m.kind = p_kind;
end;
$$;

-- 3. Alerts are only sent to the push services browsers use (Chrome and Android, Firefox, Safari,
--    Edge). Before, any https address was accepted, and a slow one held up everyone's alerts.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/' then
    raise exception 'invalid_endpoint' using errcode = '22023';
  end if;
  -- One browser, one person: when someone else signs in on the same phone, the phone's
  -- subscription moves to them (the endpoint is a long random address only that browser knows).
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_me, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- At most 10 phones or browsers per person: the oldest go.
  delete from public.push_subscriptions s
  where s.user_id = v_me
    and s.id not in (
      select id from public.push_subscriptions where user_id = v_me order by created_at desc limit 10
    );
end;
$$;
