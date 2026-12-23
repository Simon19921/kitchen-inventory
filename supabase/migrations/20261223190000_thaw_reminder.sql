-- "Take it out of the freezer tonight" as an alert (owner request 2026-12-23): the food in the
-- freezer that tomorrow's planned meals need, at the evening reminder's time (eat_reminder_time).
-- Off by default and per person. The hourly send-expiry-push run asks due_thaw_reminders(); what
-- really has to come out is decided by the function's code, the same way Home does
-- (supabase/functions/_shared/push/thaw.ts).

alter table public.profiles
  add column thaw_reminder boolean not null default false,
  add column last_thaw_reminder date;
comment on column public.profiles.thaw_reminder is 'Evening alert: take food out of the freezer for tomorrow''s planned meals.';
comment on column public.profiles.last_thaw_reminder is 'Local day of the last thaw alert (server only).';
grant update (thaw_reminder) on public.profiles to authenticated;

/**
 * People with the thaw alert on and a phone with alerts, whose evening time has come today (from
 * that time to 3 hours later, in their own time zone, never past midnight), not yet alerted today,
 * with, in one of their households, a saved recipe planned for their tomorrow (not leftovers, not
 * a meal out) and something in the freezer. Returns those households: the planned recipes and the
 * inventory to match them with. Marks nobody (mark_thaw_reminded does, for an alert really sent):
 * someone who has nothing to take out yet is looked at again by the next runs.
 */
create function public.due_thaw_reminders(p_now timestamptz default now())
returns table (user_id uuid, language text, local_day date, households jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with candidates as (
    select p.id, p.preferred_language, (p_now at time zone p.time_zone)::date as today
    from public.profiles p
    where p.thaw_reminder
      and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
      and (p_now at time zone p.time_zone)::time - p.eat_reminder_time >= interval '0'
      and (p_now at time zone p.time_zone)::time - p.eat_reminder_time < interval '3 hours'
      and p.last_thaw_reminder is distinct from (p_now at time zone p.time_zone)::date
  ),
  homes as (
    select c.id as person, m.household_id, m.joined_at, c.today
    from candidates c
    join public.household_members m on m.user_id = c.id
    where exists (select 1 from public.meal_plan p
                  where p.household_id = m.household_id and p.day = c.today + 1
                    and p.saved_recipe_id is not null and not p.leftovers)
      and exists (select 1 from public.inventory_items i
                  where i.household_id = m.household_id and i.location = 'freezer'
                    and i.deleted_at is null and i.status <> 'used_up')
  )
  select c.id, c.preferred_language, c.today,
    jsonb_agg(jsonb_build_object(
      -- Named only for a person in several households.
      'household', case when (select count(*) from public.household_members x where x.user_id = c.id) > 1 then h.name end,
      'meals', (
        select jsonb_agg(jsonb_build_object(
          'meal', p.meal,
          'title', r.title,
          'ingredients', (
            select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(g.value ->> 'name', ''), 'status', g.value ->> 'status', 'itemId', g.value ->> 'itemId') order by g.n), '[]'::jsonb)
            from jsonb_array_elements(case when jsonb_typeof(r.recipe -> 'ingredients') = 'array' then r.recipe -> 'ingredients' else '[]'::jsonb end)
              with ordinality as g(value, n))
        ) order by p.created_at)
        from public.meal_plan p
        join public.saved_recipes r on r.id = p.saved_recipe_id
        where p.household_id = h.id and p.day = c.today + 1 and not p.leftovers),
      -- No order, as the app lists the inventory: when two foods match, both take the first.
      'items', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', i.id, 'name', i.name, 'canonicalName', i.canonical_name, 'category', i.category,
          'location', i.location, 'expiresOn', i.expires_on, 'expiryEstimated', i.expiry_estimated)), '[]'::jsonb)
        from public.inventory_items i
        where i.household_id = h.id and i.deleted_at is null and i.status <> 'used_up')
    ) order by w.joined_at)
  from candidates c
  join homes w on w.person = c.id
  join public.households h on h.id = w.household_id
  group by c.id, c.preferred_language, c.today;
$$;
revoke execute on function public.due_thaw_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.due_thaw_reminders(timestamptz) to service_role;

/** Notes that this person gets their thaw alert for this day, just before it is sent. false when it
 *  was already noted (two runs at the same time): then it isn't sent again. */
create function public.mark_thaw_reminded(p_user uuid, p_day date)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with marked as (
    update public.profiles set last_thaw_reminder = p_day
    where id = p_user and last_thaw_reminder is distinct from p_day
    returning id
  )
  select exists (select 1 from marked);
$$;
revoke execute on function public.mark_thaw_reminded(uuid, date) from public, anon, authenticated;
grant execute on function public.mark_thaw_reminded(uuid, date) to service_role;
