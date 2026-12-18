-- Review 2026-12-18: data the app no longer needs is deleted for good, once a day.
--
-- * Removed inventory items and shopping lines are only marked (deleted_at, so the removal
--   reaches the other phones through live updates). Undo happens within seconds, so after
--   7 days nothing needs them: they are deleted (owner choice 2026-12-18: a week at most). Live updates never send the deletion
--   itself (they listen per household and Realtime can't filter DELETE events).
-- * Recipe suggestions are kept for the day they were made; older ones are never shown.
-- * Daily AI counts older than 90 days, and invitation codes expired more than 30 days ago.

create function private.purge_old_rows()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items integer;
  v_lines integer;
  v_suggestions integer;
  v_usage integer;
  v_invites integer;
  v_today date := (now() at time zone 'America/Toronto')::date;
begin
  delete from public.inventory_items where deleted_at < now() - interval '7 days';
  get diagnostics v_items = row_count;
  delete from public.shopping_list_items where deleted_at < now() - interval '7 days';
  get diagnostics v_lines = row_count;
  delete from public.recipe_suggestions where day < v_today - 7;
  get diagnostics v_suggestions = row_count;
  delete from public.ai_usage where day < v_today - 90;
  get diagnostics v_usage = row_count;
  delete from public.invite_codes where expires_at < now() - interval '30 days';
  get diagnostics v_invites = row_count;
  return jsonb_build_object('inventory_items', v_items, 'shopping_list_items', v_lines,
    'recipe_suggestions', v_suggestions, 'ai_usage', v_usage, 'invite_codes', v_invites);
end;
$$;
revoke execute on function private.purge_old_rows() from public, anon, authenticated;

select cron.schedule('purge-old-rows', '41 8 * * *', 'select private.purge_old_rows()');
