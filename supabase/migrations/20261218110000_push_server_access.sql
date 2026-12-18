-- M4 fix: send-expiry-push read and removed push addresses directly in the table with the
-- server key. The hosted project does not open new tables to the API roles without an explicit
-- grant (the local stack did), so sending failed there. The function now goes through these
-- two functions, callable by the server only, like the rest of the alert code.

/** A person's phones with alerts on (address and keys), oldest first. */
create function public.push_addresses_of(p_user uuid)
returns table (endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  where s.user_id = p_user
  order by s.created_at;
$$;
revoke execute on function public.push_addresses_of(uuid) from public, anon, authenticated;
grant execute on function public.push_addresses_of(uuid) to service_role;

/** Forgets a phone the push service says is gone. */
create function public.forget_push_address(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;
revoke execute on function public.forget_push_address(text) from public, anon, authenticated;
grant execute on function public.forget_push_address(text) to service_role;

-- Like the hosted project: the server key has no direct access to the table, so the local
-- tests fail the same way if code goes around the two functions above.
revoke all on public.push_subscriptions from service_role;
