-- M3b (owner decision): sign-up by invitation only, for now.
--
-- Anyone can still receive a sign-in email, but an account can only start a household with
-- a one-time "new household" code, and only join one with that household's invite code.
-- Without a household nobody can read anything or use the AI functions (use_ai_quota needs
-- one), so strangers who find the app's address cannot use the shared free AI quota.
--
-- Codes:
--   kind 'join'           made by a member (Settings → Invite), joins their household (72 h).
--   kind 'new_household'  made by a member with "Share the app" (7 days), or by the project
--                         owner with admin_app_invite() in the SQL editor (bootstrap). Starts a
--                         new, separate household.

alter table public.invite_codes
  add column kind text not null default 'join' check (kind in ('join', 'new_household'));
alter table public.invite_codes alter column household_id drop not null;
alter table public.invite_codes
  add constraint invite_codes_join_needs_household check (kind = 'new_household' or household_id is not null);
comment on column public.invite_codes.household_id is
  'For join codes: the household to join. For new_household codes: the inviting household (null when made by the project owner).';

-- ---------------------------------------------------------------------------
-- One place that makes codes (internal; not callable by clients)
-- ---------------------------------------------------------------------------

create function public.insert_invite(p_household_id uuid, p_kind text, p_ttl interval, p_created_by uuid)
returns public.invite_codes
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- No 0/O, 1/I/L: easy to read aloud and type.
  c_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
  v_invite public.invite_codes;
begin
  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      v_code := v_code || substr(c_alphabet, (get_byte(v_bytes, i) % length(c_alphabet)) + 1, 1);
    end loop;
    begin
      insert into public.invite_codes (household_id, kind, code, expires_at, created_by)
      values (p_household_id, p_kind, v_code, now() + p_ttl, p_created_by)
      returning * into v_invite;
      return v_invite;
    exception when unique_violation then
      -- Astronomically rare; try another code.
    end;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Join codes: unchanged behavior, but only 'join' codes are replaced or accepted
-- ---------------------------------------------------------------------------

create or replace function public.create_invite()
returns public.invite_codes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select household_id into v_household_id from public.household_members where user_id = v_uid;
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

  -- One live join code per household: a new code replaces any unused one.
  delete from public.invite_codes where household_id = v_household_id and kind = 'join' and not used;

  return public.insert_invite(v_household_id, 'join', interval '72 hours', v_uid);
end;
$$;

create or replace function public.join_household(p_code text)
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
  -- Same error whether the code is unknown, used, expired or of the other kind: reveals nothing.
  if v_invite.id is null or v_invite.used or v_invite.expires_at <= now() or v_invite.kind <> 'join' then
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
-- New households need a 'new_household' code
-- ---------------------------------------------------------------------------

drop function public.create_household(text);

create function public.create_household(p_name text, p_code text)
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
  if v_invite.id is null or v_invite.used or v_invite.expires_at <= now() or v_invite.kind <> 'new_household' then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;

  insert into public.households (name, created_by)
  values (btrim(p_name), v_uid)
  returning * into v_household;

  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, v_uid, 'owner');

  update public.invite_codes
  set used = true, used_by = v_uid, used_at = now()
  where id = v_invite.id;

  return v_household;
end;
$$;

/** "Share the app": a one-time code to start a new household, valid 7 days. */
create function public.create_app_invite()
returns public.invite_codes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select household_id into v_household_id from public.household_members where user_id = v_uid;
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;

  delete from public.invite_codes
  where household_id = v_household_id and kind = 'new_household' and not used and expires_at <= now();
  -- Each share makes its own code; 10 waiting at once is plenty for a family.
  if (select count(*) from public.invite_codes
      where household_id = v_household_id and kind = 'new_household' and not used) >= 10 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;

  return public.insert_invite(v_household_id, 'new_household', interval '7 days', v_uid);
end;
$$;

/** Which kind a code is, so the app shows "join" or "start a household". Null if not usable. */
create function public.invite_kind(p_code text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select i.kind
  from public.invite_codes i
  where (select auth.uid()) is not null
    and i.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
    and not i.used
    and i.expires_at > now();
$$;

/**
 * For the project owner only (Supabase SQL editor) and tests: a code to start a household when
 * no member can make one, e.g. on a fresh project.  select code from public.admin_app_invite();
 */
create function public.admin_app_invite(p_days int default 7)
returns public.invite_codes
language sql
security definer
set search_path = ''
as $$
  select * from public.insert_invite(null, 'new_household', make_interval(days => greatest(1, least(p_days, 30))), null);
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke execute on function
  public.insert_invite(uuid, text, interval, uuid),
  public.create_household(text, text),
  public.create_app_invite(),
  public.invite_kind(text),
  public.admin_app_invite(int)
  from public, anon, authenticated;

grant execute on function
  public.create_household(text, text),
  public.create_app_invite(),
  public.invite_kind(text)
  to authenticated;

grant execute on function public.admin_app_invite(int) to service_role;
