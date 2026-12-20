-- Leftovers in the morning alert (owner request 2026-12-19, answers 2026-12-20; docs/PLANS-LEFTOVERS.md
-- part 1): leftovers keep only about 3 days, so leftovers in the fridge join the morning alert the
-- day before and on their last day, whatever "days before" the person chose (one notification, not
-- two). Each item now says whether it is leftovers, for the wording ("eat by tomorrow, or freeze").
-- Same signature and rights as before (several_households).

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
        else (p_now at time zone p.time_zone)::time >= p.notify_time
         and (p_now at time zone p.time_zone)::time < p.notify_time + interval '3 hours'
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
