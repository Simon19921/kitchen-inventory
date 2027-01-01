-- "Share the app" codes only from a household that was started with a code (owner's answer, 2027-01-01).
--
-- Anyone already in a household may start another one without a code (DECISIONS, 2026-12-18), and is its
-- owner. Until now that also let any member, or a "Recipes and list" guest, hand out "Share the app" codes
-- from it, though that is for owners and managers: the invitation-only rule, which keeps the shared free AI
-- quota for invited people, was only as strong as the least trusted person invited. A household started
-- without a code still works in every other way, and its owner can still share the app from a household
-- started with one. Households that exist already count as started with a code.

alter table public.households add column started_with_code boolean not null default true;

create or replace function public.create_household(p_name text, p_code text)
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
  v_member boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_member := exists (select 1 from public.household_members where user_id = v_uid);

  -- A first household needs a "Share the app" code; someone already in a household doesn't.
  if not v_member or v_code <> '' then
    select * into v_invite from public.invite_codes where code = v_code for update;
    if v_invite.id is null or v_invite.used or v_invite.expires_at <= now() or v_invite.kind <> 'new_household' then
      raise exception 'invalid_invite' using errcode = 'P0001';
    end if;
  end if;

  insert into public.households (name, created_by, started_with_code)
  values (btrim(p_name), v_uid, v_invite.id is not null)
  returning * into v_household;

  -- The 5-household limit is checked here (trigger); it rolls the new household back too.
  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, v_uid, 'owner');

  if v_invite.id is not null then
    update public.invite_codes
    set used = true, used_by = v_uid, used_at = now()
    where id = v_invite.id;
  end if;

  return v_household;
end;
$$;

create or replace function public.create_app_invite(p_household_id uuid default null)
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
  v_household_id := public.member_household(v_uid, p_household_id);
  perform public.require_manager(v_household_id);
  -- Started without a code: its owner can't hand out codes from it.
  if not (select h.started_with_code from public.households h where h.id = v_household_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  delete from public.invite_codes
  where household_id = v_household_id and kind = 'new_household' and not used and expires_at <= now();
  if (select count(*) from public.invite_codes
      where household_id = v_household_id and kind = 'new_household' and not used) >= 10 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;

  return public.insert_invite(v_household_id, 'new_household', interval '7 days', v_uid);
end;
$$;
