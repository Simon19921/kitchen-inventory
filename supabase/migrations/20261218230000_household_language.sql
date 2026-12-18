-- The household's language (owner request 2026-12-18): food names the AI writes (photos and
-- typed changes) are in this language, so the shared inventory reads the same on every phone.
-- Questions and the app itself stay in each person's own language.

alter table public.households
  add column language text not null default 'fr-CA' check (language in ('en', 'fr-CA'));

-- Existing households: the language of the person who created them.
update public.households h
set language = p.preferred_language
from public.profiles p
where p.id = h.created_by and p.preferred_language <> h.language;

-- New households start in their creator's language (create_household inserts them).
create or replace function public.household_language_from_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    new.language := coalesce((select preferred_language from public.profiles where id = new.created_by), new.language);
  end if;
  return new;
end;
$$;

revoke all on function public.household_language_from_creator() from public, anon, authenticated;

create trigger households_language_from_creator
  before insert on public.households
  for each row execute function public.household_language_from_creator();

-- Members can change it, like the name (the update policy already limits rows to members).
grant update (language) on public.households to authenticated;
