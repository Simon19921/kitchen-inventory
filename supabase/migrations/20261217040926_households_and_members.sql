-- M1: households, members, profiles, invite codes, and Row-Level Security.
--
-- Security model (Development Plan section 4):
--   * A user can read or write a household-owned row only if they are in household_members
--     for that household.
--   * In the MVP a user belongs to at most one household (unique user_id).
--   * Rows that grant access (households, household_members, invite_codes) are only created
--     through the security-definer functions below, never by direct INSERT from the client.
--   * The anon role (signed-out visitors) gets nothing.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  preferred_language text not null default 'fr-CA' check (preferred_language in ('en', 'fr-CA')),
  time_zone text not null default 'America/Toronto' check (char_length(time_zone) between 1 and 64),
  notify_days_before smallint not null default 2 check (notify_days_before between 0 and 14),
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'Spec section 4 "User". Email stays in auth.users.';

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  dietary_preference text check (char_length(dietary_preference) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id),
  -- MVP: one household per user (multi-household is M10).
  constraint household_members_one_household_per_user unique (user_id)
);

create table public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  expires_at timestamptz not null,
  used boolean not null default false,
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index invite_codes_household_id_idx on public.invite_codes (household_id);

-- ---------------------------------------------------------------------------
-- Helper functions used by policies. SECURITY DEFINER so that the policy on
-- household_members can consult household_members without recursion.
-- ---------------------------------------------------------------------------

create function public.is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household_id
      and m.user_id = (select auth.uid())
  );
$$;

create function public.shares_household_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members mine
    join public.household_members theirs on theirs.household_id = mine.household_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = p_user_id
  );
$$;

-- ---------------------------------------------------------------------------
-- Profile row for every new auth user
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');
  v_lang text := new.raw_user_meta_data ->> 'preferred_language';
begin
  insert into public.profiles (id, display_name, preferred_language)
  values (
    new.id,
    left(coalesce(v_name, nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Me'), 60),
    case when v_lang in ('en', 'fr-CA') then v_lang else 'fr-CA' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Household actions (the only way to create access-granting rows)
-- ---------------------------------------------------------------------------

create function public.create_household(p_name text)
returns public.households
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household public.households;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'already_in_household' using errcode = 'P0001';
  end if;

  insert into public.households (name, created_by)
  values (btrim(p_name), v_uid)
  returning * into v_household;

  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, v_uid, 'owner');

  return v_household;
end;
$$;

create function public.create_invite()
returns public.invite_codes
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- No 0/O, 1/I/L: easy to read aloud and type.
  c_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
  v_code text;
  v_bytes bytea;
  v_invite public.invite_codes;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select household_id into v_household_id from public.household_members where user_id = v_uid;
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

  -- One live code per household: a new code replaces any unused one.
  delete from public.invite_codes where household_id = v_household_id and not used;

  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      v_code := v_code || substr(c_alphabet, (get_byte(v_bytes, i) % length(c_alphabet)) + 1, 1);
    end loop;
    begin
      insert into public.invite_codes (household_id, code, expires_at, created_by)
      values (v_household_id, v_code, now() + interval '72 hours', v_uid)
      returning * into v_invite;
      exit;
    exception when unique_violation then
      -- Astronomically rare; try another code.
    end;
  end loop;

  return v_invite;
end;
$$;

create function public.join_household(p_code text)
returns public.households
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_invite public.invite_codes;
  v_household public.households;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'already_in_household' using errcode = 'P0001';
  end if;

  select * into v_invite from public.invite_codes where code = v_code for update;
  -- Same error whether the code is unknown, used or expired: reveals nothing.
  if v_invite.id is null or v_invite.used or v_invite.expires_at <= now() then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_invite.household_id, v_uid, 'member');

  update public.invite_codes
  set used = true, used_by = v_uid, used_at = now()
  where id = v_invite.id;

  select * into v_household from public.households where id = v_invite.household_id;
  return v_household;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.invite_codes enable row level security;

create policy "profiles: read self and household members"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_household_with(id));

create policy "profiles: update self"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "households: members read"
  on public.households for select to authenticated
  using (public.is_household_member(id));

create policy "households: members update"
  on public.households for update to authenticated
  using (public.is_household_member(id))
  with check (public.is_household_member(id));

create policy "household_members: members read"
  on public.household_members for select to authenticated
  using (public.is_household_member(household_id));

create policy "invite_codes: members read"
  on public.invite_codes for select to authenticated
  using (public.is_household_member(household_id));

create policy "invite_codes: members revoke"
  on public.invite_codes for delete to authenticated
  using (public.is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- Privileges: explicit, least privilege. RLS still applies on top of these.
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.households, public.household_members, public.invite_codes
  from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, preferred_language, time_zone, notify_days_before) on public.profiles to authenticated;
grant select on public.households to authenticated;
grant update (name, dietary_preference) on public.households to authenticated;
grant select on public.household_members to authenticated;
grant select, delete on public.invite_codes to authenticated;

revoke execute on function
  public.is_household_member(uuid),
  public.shares_household_with(uuid),
  public.handle_new_user(),
  public.create_household(text),
  public.create_invite(),
  public.join_household(text)
  from public, anon, authenticated;

grant execute on function
  public.is_household_member(uuid),
  public.shares_household_with(uuid),
  public.create_household(text),
  public.create_invite(),
  public.join_household(text)
  to authenticated;
