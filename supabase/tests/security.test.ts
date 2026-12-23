// Guard against a future migration forgetting a security step. Supabase's defaults open every
// new table and function to signed-out visitors (anon) and signed-in users (authenticated), so
// each migration must revoke them. This test reads the database catalog and fails if:
//   * a table in `public` doesn't have Row-Level Security on,
//   * signed-out visitors can touch any table or call any function,
//   * signed-in users can call a function that isn't on the list below,
//   * signed-in users can insert/update/delete outside the list below,
//   * a SECURITY DEFINER function runs without a fixed search_path.
// Adding a table or function? Add it here on purpose, with its policies tested elsewhere.
// Run: npm run test:rls (reads the catalog with psql inside the local database container).
import { execSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

function sql(query: string): string[][] {
  const container = execSync("docker ps --filter name=supabase_db_ --format '{{.Names}}'", { encoding: 'utf8' }).trim().split('\n')[0]
  const out = execSync(`docker exec -i ${container} psql -U postgres -d postgres -At -F '|'`, { input: query, encoding: 'utf8' })
  return out.trim() ? out.trim().split('\n').map((l) => l.split('|')) : []
}

/** Functions the app may call when signed in. */
const CALLABLE = [
  'can_edit_inventory',
  'can_manage_household',
  'create_app_invite',
  'create_household',
  'create_invite',
  'delete_household',
  'household_role',
  'invite_kind',
  'is_household_member',
  'join_household',
  'leave_household',
  'log_app_error',
  'open_one',
  'remove_member',
  'save_push_subscription',
  'send_feedback',
  'set_member_name',
  'set_member_role',
  'shares_household_with',
  'use_ai_quota',
  'use_web_search',
]

/** What signed-in users may write directly (always further limited by the table's policies). */
const WRITABLE = [
  'disliked_foods:DELETE',
  'disliked_foods:INSERT',
  'exact_foods:DELETE',
  'exact_foods:INSERT',
  'hidden_recipes:DELETE',
  'hidden_recipes:INSERT',
  'households:UPDATE',
  'inventory_items:INSERT',
  'inventory_items:UPDATE',
  'invite_codes:DELETE',
  'meal_plan:DELETE',
  'meal_plan:INSERT',
  'profiles:UPDATE',
  'push_subscriptions:DELETE',
  'recipe_sites:DELETE',
  'recipe_sites:INSERT',
  'recipe_suggestions:INSERT',
  'recipe_suggestions:UPDATE',
  'regular_items:DELETE',
  'regular_items:INSERT',
  'regular_items:UPDATE',
  'saved_recipes:DELETE',
  'saved_recipes:INSERT',
  'saved_recipes:UPDATE',
  'shopping_list_items:INSERT',
  'shopping_list_items:UPDATE',
  'shopping_settings:INSERT',
  'shopping_settings:UPDATE',
  'stores:DELETE',
  'stores:INSERT',
]

describe('database security guard', () => {
  it('every table has Row-Level Security on', () => {
    const off = sql(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`)
    expect(off).toEqual([])
  })

  it('signed-out visitors cannot touch any table or call any function', () => {
    const tables = sql(`select table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'anon'
      union select table_name, privilege_type from information_schema.column_privileges
      where table_schema = 'public' and grantee = 'anon'`)
    expect(tables).toEqual([])
    const fns = sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`)
    expect(fns).toEqual([])
  })

  it('signed-in users can call only the listed functions', () => {
    const fns = sql(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') order by 1`)
    expect(fns.map((r) => r[0])).toEqual(CALLABLE)
  })

  it('signed-in users can write only where listed', () => {
    const writes = sql(`select distinct table_name || ':' || privilege_type from (
        select table_name, privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and grantee = 'authenticated'
        union select table_name, privilege_type from information_schema.column_privileges
        where table_schema = 'public' and grantee = 'authenticated') g
      where privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE') order by 1`)
    expect(writes.map((r) => r[0])).toEqual(WRITABLE)
  })

  it('every SECURITY DEFINER function has a fixed search_path', () => {
    const loose = sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)
    expect(loose).toEqual([])
  })
})
