-- Error log for debugging (owner answer 2026-12-18: "Yes, me and you for debugging").
--
-- When a screen crashes or a request fails for an unexpected reason, the app writes one line:
-- what kind (crash or request), an error code, the screen (the first part of its address), the
-- app version and, for a crash, the error's type and where it happened in the app's code. Never
-- names, food, photos, emails, messages or who sent it: the table has no user or household.
--
-- The table lives in its own schema that the API does not expose, with Row-Level Security on and
-- no policy: nobody can read it through the app. Signed-in people can only add a line through
-- public.log_app_error, which checks every field, caps the total at 200 lines an hour (a bug in a
-- loop can't fill the database) and deletes lines older than 30 days. The owner and Claude read it
-- with the manual "Error log" GitHub workflow, which dumps this schema's rows (no SQL is run on the
-- hosted project).

create schema diagnostics;
revoke all on schema diagnostics from public, anon, authenticated;

create table diagnostics.app_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('crash', 'request')),
  code text not null check (code ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  screen text not null check (screen ~ '^[a-z0-9-]{0,30}$'),
  version text not null check (version ~ '^[A-Za-z0-9_.+-]{1,40}$'),
  detail text check (detail is null or (length(detail) <= 300 and detail ~ '^[A-Za-z0-9_.:$@/ ()<>-]*$'))
);
create index app_errors_at_idx on diagnostics.app_errors (at);
alter table diagnostics.app_errors enable row level security;
revoke all on diagnostics.app_errors from public, anon, authenticated;

create function public.log_app_error(p_kind text, p_code text, p_screen text, p_version text, p_detail text default null)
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
  insert into diagnostics.app_errors (kind, code, screen, version, detail)
  values (p_kind, p_code, p_screen, p_version, nullif(p_detail, ''));
end;
$$;
revoke execute on function public.log_app_error(text, text, text, text, text) from public, anon;
grant execute on function public.log_app_error(text, text, text, text, text) to authenticated;

-- Old lines also go when no new error comes in.
select cron.schedule('purge-app-errors', '51 8 * * *', $$delete from diagnostics.app_errors where at < now() - interval '30 days'$$);
