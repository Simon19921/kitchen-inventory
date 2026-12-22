-- Crash reporting on every phone, and Send feedback (owner request 2026-12-21: "it would need some
-- kind of crash reporting, but for iPhone and Android. It would also need some kind of support tab
-- and/or a send feedback option").
--
-- 1. Error log lines say which kind of app they came from (the Android app, the installed web app
--    or a browser, on Android, iPhone or a computer), and the Android app's own crashes (Java, not
--    the web page) are a third kind, "native". Still no message, name, food or person.
-- 2. Feedback: what a person writes in More → Help and feedback. It is personal (their words, and
--    their email when they ask for a reply), so it lives in its own schema that the API does not
--    expose, with Row-Level Security on and no policy: nobody reads it through the app. People only
--    add to it through public.send_feedback, which checks every field, allows 5 a day per person and
--    deletes what is older than 180 days. It goes when the person's account is deleted. The owner
--    reads it in the Supabase dashboard (Table Editor → schema "support").

-- 1. Error log
alter table diagnostics.app_errors
  add column platform text check (platform is null or platform ~ '^[a-z-]{1,24}$');
alter table diagnostics.app_errors drop constraint app_errors_kind_check;
alter table diagnostics.app_errors add constraint app_errors_kind_check check (kind in ('crash', 'request', 'native'));

-- A sixth argument with a default: replace the function (an overload would make the old five-argument
-- calls ambiguous). Apps still open on the old version keep working: platform stays empty.
drop function public.log_app_error(text, text, text, text, text);
create function public.log_app_error(p_kind text, p_code text, p_screen text, p_version text, p_detail text default null, p_platform text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if (select count(*) from diagnostics.app_errors where at > now() - interval '1 hour') >= 200 then
    return;
  end if;
  delete from diagnostics.app_errors where at < now() - interval '30 days';
  insert into diagnostics.app_errors (kind, code, screen, version, detail, platform)
  values (p_kind, p_code, p_screen, p_version, nullif(p_detail, ''), nullif(p_platform, ''));
end;
$$;
revoke execute on function public.log_app_error(text, text, text, text, text, text) from public, anon;
grant execute on function public.log_app_error(text, text, text, text, text, text) to authenticated;

-- 2. Feedback
create schema support;
revoke all on schema support from public, anon, authenticated;

create table support.feedback (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('problem', 'idea', 'other')),
  message text not null check (length(message) between 1 and 2000),
  -- Only when the person ticked "You may answer me by email" and their account has an email.
  reply_to text check (reply_to is null or length(reply_to) <= 320),
  language text not null check (language in ('en', 'fr')),
  -- App version, kind of app, screen and recent error codes, when the person left them included.
  details text check (details is null or length(details) <= 1000)
);
create index feedback_user_at_idx on support.feedback (user_id, at);
create index feedback_at_idx on support.feedback (at);
alter table support.feedback enable row level security;
revoke all on support.feedback from public, anon, authenticated;

create function public.send_feedback(p_kind text, p_message text, p_language text, p_reply boolean default false, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_message text := btrim(coalesce(p_message, ''));
  v_email text;
begin
  if v_user is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('problem', 'idea', 'other')
     or p_language is null or p_language not in ('en', 'fr')
     or length(v_message) not between 1 and 2000
     or length(coalesce(p_details, '')) > 1000 then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if (select count(*) from support.feedback where user_id = v_user and at > now() - interval '1 day') >= 5 then
    raise exception 'feedback_limit' using errcode = 'P0001';
  end if;
  if p_reply then
    select nullif(email, '') into v_email from auth.users where id = v_user;
  end if;
  delete from support.feedback where at < now() - interval '180 days';
  insert into support.feedback (user_id, kind, message, reply_to, language, details)
  values (v_user, p_kind, v_message, v_email, p_language, nullif(btrim(coalesce(p_details, '')), ''));
end;
$$;
revoke execute on function public.send_feedback(text, text, text, boolean, text) from public, anon;
grant execute on function public.send_feedback(text, text, text, boolean, text) to authenticated;

-- Old feedback also goes when nobody writes.
select cron.schedule('purge-feedback', '53 8 * * *', $$delete from support.feedback where at < now() - interval '180 days'$$);
