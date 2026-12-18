-- M4: estimated expiry dates and expiry alerts (Web Push, one morning check per person).
--
-- How the alerts work (docs/DECISIONS.md, "M4"):
-- - Each phone that turns alerts on saves its push subscription (save_push_subscription).
-- - An hourly Supabase Cron job calls the send-expiry-push Edge Function with a random secret
--   made here and kept in Vault. The function asks due_expiry_alerts() who has reached their
--   morning time today, and sends each of them one notification listing the food that expires
--   within their chosen number of days.
-- - The push (VAPID) keys are made by the function the first time it needs them and kept in
--   Vault, so no person ever handles them. The function also records its own address in Vault
--   for the Cron job (the database cannot know the project's URL).
-- Everything the function needs goes through functions only the service role can run.

-- ---------------------------------------------------------------------------
-- Estimated expiry dates
-- ---------------------------------------------------------------------------

alter table public.inventory_items
  add column expiry_estimated boolean not null default false;
comment on column public.inventory_items.expiry_estimated is
  'True when expires_on is the app''s estimate (shelf-life table), false when a person set it.';
grant insert (expiry_estimated), update (expiry_estimated) on public.inventory_items to authenticated;

-- ---------------------------------------------------------------------------
-- Alert settings (time zone and days before already exist on profiles)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column notify_time time not null default '08:00'
    check (notify_time between '05:00' and '21:00' and extract(second from notify_time) = 0),
  add column last_expiry_check date;
comment on column public.profiles.notify_time is 'Local morning time for expiry alerts (in time_zone).';
comment on column public.profiles.last_expiry_check is 'Local day of the last alert check (server only).';
grant update (notify_time) on public.profiles to authenticated;

create function public.check_time_zone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.time_zone) then
    raise exception 'invalid_time_zone' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_time_zone() from public, anon, authenticated;

create trigger profiles_time_zone
  before insert or update of time_zone on public.profiles
  for each row execute function public.check_time_zone();

-- ---------------------------------------------------------------------------
-- Push subscriptions (Spec section 4, "PushSubscription")
-- ---------------------------------------------------------------------------

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  created_at timestamptz not null default now()
);
comment on table public.push_subscriptions is
  'One row per phone or browser with expiry alerts on. The push service gives the endpoint and keys.';
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "push_subscriptions: own rows"
  on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

create policy "push_subscriptions: remove own"
  on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.push_subscriptions from anon, authenticated;
-- The keys are never read back by the app. Saving goes through save_push_subscription.
grant select (id, endpoint, created_at), delete on public.push_subscriptions to authenticated;

create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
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
revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Server-side values in Vault, reachable only through service-role functions
-- ---------------------------------------------------------------------------

-- The Cron job's secret: random, made once here, never leaves the database and the function.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'expiry_cron_secret',
  'Sent by the hourly Cron job to the send-expiry-push function')
where not exists (select 1 from vault.secrets where name = 'expiry_cron_secret');

create function public.vault_read(p_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name;
$$;
-- Only the names below may be read, and only by the service role.
revoke execute on function public.vault_read(text) from public, anon, authenticated;

create function public.vault_write(p_name text, p_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then
    perform vault.create_secret(p_value, p_name);
  else
    perform vault.update_secret(v_id, p_value);
  end if;
end;
$$;
revoke execute on function public.vault_write(text, text) from public, anon, authenticated;

/** The push (VAPID) keys, or nothing before the function first makes them. */
create function public.push_keys()
returns table (public_key text, private_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select public.vault_read('push_vapid_public'), public.vault_read('push_vapid_private')
  where public.vault_read('push_vapid_public') is not null;
$$;
revoke execute on function public.push_keys() from public, anon, authenticated;
grant execute on function public.push_keys() to service_role;

/** Keeps the first keys saved: two function calls racing both get the same pair back. */
create function public.save_push_keys(p_public text, p_private text)
returns table (public_key text, private_key text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if char_length(p_public) not between 80 and 100 or char_length(p_private) not between 40 and 50 then
    raise exception 'invalid_keys' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('push_vapid_keys'));
  if public.vault_read('push_vapid_public') is null then
    perform public.vault_write('push_vapid_private', p_private);
    perform public.vault_write('push_vapid_public', p_public);
  end if;
  return query select * from public.push_keys();
end;
$$;
revoke execute on function public.save_push_keys(text, text) from public, anon, authenticated;
grant execute on function public.save_push_keys(text, text) to service_role;

create function public.check_expiry_cron_secret(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_secret = public.vault_read('expiry_cron_secret'), false);
$$;
revoke execute on function public.check_expiry_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_expiry_cron_secret(text) to service_role;

/** The function's own address (https://<project>.supabase.co/functions/v1/send-expiry-push). */
create function public.save_expiry_function_url(p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_url !~ '^https?://[^/]+/functions/v1/send-expiry-push$' then
    raise exception 'invalid_url' using errcode = '22023';
  end if;
  if public.vault_read('expiry_function_url') is distinct from p_url then
    perform public.vault_write('expiry_function_url', p_url);
  end if;
end;
$$;
revoke execute on function public.save_expiry_function_url(text) from public, anon, authenticated;
grant execute on function public.save_expiry_function_url(text) to service_role;

-- ---------------------------------------------------------------------------
-- Who to alert now
-- ---------------------------------------------------------------------------

/**
 * People with alerts on whose morning time has come today (between their time and 3 hours
 * later, in their own time zone) and who were not checked yet today; marks them as checked.
 * With p_user (a "Send a test now" tap), only that person, whatever the time, without marking.
 * Items: their household's food expiring from today to today + their days before.
 */
create function public.due_expiry_alerts(p_now timestamptz default now(), p_user uuid default null)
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
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'daysLeft', i.expires_on - c.local_day)
                       order by i.expires_on, i.name)
      from public.inventory_items i
      join public.household_members m on m.household_id = i.household_id
      where m.user_id = c.id
        and i.deleted_at is null
        and i.status <> 'used_up'
        and i.expires_on between c.local_day and c.local_day + c.notify_days_before
    ), '[]'::jsonb)
  from candidates c;
end;
$$;
revoke execute on function public.due_expiry_alerts(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.due_expiry_alerts(timestamptz, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Hourly job
-- ---------------------------------------------------------------------------

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- While a request waits, its headers (with the Cron secret) sit in net.http_request_queue.
-- Supabase grants the API roles access to the net schema and a migration cannot take it back
-- (the grants belong to supabase_admin), but app users can only reach the database through the
-- API, which serves the public schema only (supabase/config.jsonc, api.schemas): the database
-- tests check that the API refuses the net, vault and cron schemas. The secret only lets the
-- caller start a check that would run within the hour anyway.

-- Not in an API schema: only Cron (as postgres) runs it. Does nothing until the function has
-- recorded its address (the first time someone turns alerts on).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

/** Returns the pg_net request id (see net._http_response), or null when not set up yet. */
create function private.run_expiry_alerts()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := public.vault_read('expiry_function_url');
  v_secret text := public.vault_read('expiry_cron_secret');
begin
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    body := '{"action":"run"}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke execute on function private.run_expiry_alerts() from public, anon, authenticated;

select cron.schedule('expiry-alerts', '7 * * * *', 'select private.run_expiry_alerts()');
