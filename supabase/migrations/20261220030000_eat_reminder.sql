-- The evening reminder (owner request 2026-12-19, answer 2026-12-20; docs/PLANS-LEFTOVERS.md part 2):
-- "It should just ask if you've eaten anything from the inventory, so it should be updated."
-- Off by default and per person (on the profile, for all their phones), at a chosen evening time.
-- The hourly send-expiry-push run asks due_eat_reminders() who has reached that time today.
--
-- Also fixes the morning check for a time late in the evening: "time + 3 hours" wraps past
-- midnight (21:00 + 3 hours is 00:00), so a 21:00 alert never came. Both checks now compare how
-- long after the chosen time it is.

alter table public.profiles
  add column eat_reminder boolean not null default false,
  add column eat_reminder_time time not null default '19:30'
    check (eat_reminder_time between '12:00' and '23:00' and extract(second from eat_reminder_time) = 0),
  add column last_eat_reminder date;
comment on column public.profiles.eat_reminder is 'Evening reminder to update the inventory with what was eaten.';
comment on column public.profiles.eat_reminder_time is 'Local time of the evening reminder (in time_zone).';
comment on column public.profiles.last_eat_reminder is 'Local day of the last evening reminder (server only).';
grant update (eat_reminder, eat_reminder_time) on public.profiles to authenticated;

/**
 * People with the evening reminder on and a phone with alerts, whose reminder time has come today
 * (from that time to 3 hours later, in their own time zone, never past midnight) and who were not
 * reminded yet today; marks them as reminded.
 */
create function public.due_eat_reminders(p_now timestamptz default now())
returns table (user_id uuid, language text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidates as (
    select p.id, p.preferred_language, (p_now at time zone p.time_zone)::date as local_day
    from public.profiles p
    where p.eat_reminder
      and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
      and (p_now at time zone p.time_zone)::time - p.eat_reminder_time >= interval '0'
      and (p_now at time zone p.time_zone)::time - p.eat_reminder_time < interval '3 hours'
      and p.last_eat_reminder is distinct from (p_now at time zone p.time_zone)::date
  ),
  marked as (
    update public.profiles p
    set last_eat_reminder = c.local_day
    from candidates c
    where p.id = c.id
    returning p.id
  )
  select c.id, c.preferred_language from candidates c;
end;
$$;
revoke execute on function public.due_eat_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.due_eat_reminders(timestamptz) to service_role;

-- The morning check, unchanged except for the time window (same signature and rights).
create or replace function public.due_expiry_alerts(p_now timestamptz default now(), p_user uuid default null)
returns table (user_id uuid, language text, days_before smallint, items jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidates as (
    select p.id, p.preferred_language, p.notify_days_before,
           (p_now at time zone p.time_zone)::date as local_day
    from public.profiles p
    where exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
      and case
        when p_user is not null then p.id = p_user
        else (p_now at time zone p.time_zone)::time - p.notify_time >= interval '0'
         and (p_now at time zone p.time_zone)::time - p.notify_time < interval '3 hours'
         and p.last_expiry_check is distinct from (p_now at time zone p.time_zone)::date
      end
  ),
  marked as (
    update public.profiles p
    set last_expiry_check = c.local_day
    from candidates c
    where p.id = c.id and p_user is null
    returning p.id
  )
  select c.id, c.preferred_language, c.notify_days_before,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'daysLeft', i.expires_on - c.local_day,
                                          'household', h.name,
                                          'leftovers', i.category = 'leftovers' and i.location = 'fridge')
                       order by i.expires_on, i.name)
      from public.inventory_items i
      join public.household_members m on m.household_id = i.household_id
      join public.households h on h.id = i.household_id
      where m.user_id = c.id
        and i.deleted_at is null
        and i.status <> 'used_up'
        and (i.expires_on between c.local_day and c.local_day + c.notify_days_before
             or (i.category = 'leftovers' and i.location = 'fridge'
                 and i.expires_on between c.local_day and c.local_day + 1))
    ), '[]'::jsonb)
  from candidates c;
end;
$$;
