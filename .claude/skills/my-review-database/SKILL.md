---
name: my-review-database
description: Review migrations, queries and server functions of a change - soundness, speed as the data grows, order of deployment. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Database and server

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

The hosted database has real rows and no test copy: a migration runs there once, by itself, on the merge. Who may read what belongs to the security reviewer.

**Where to look first:** `supabase/migrations/` (applied in order, never edited once merged), `supabase/functions/`, `services/supabase.ts`, the jobs created by migrations.
Read what the changed tables and functions have become after **all** migrations. The `supabase-postgres-best-practices` skill has the details, by subject.

| Line | What to look for |
| --- | --- |
| `existing_rows` | A constraint, a type, a "not null" or a unique index on a table with rows that break it; a default that is wrong for the old ones. |
| `migration_runs` | It fails halfway, locks a table, depends on something only the local stack has, edits a merged file, or replaces a function by an older copy of it. |
| `order_live` | The app and the database go live separately: old app with new database, new app with old one, both for a while. |
| `queries` | A filter or an order without an index, row rules worked out again for each row, a list without a limit or cut at 1,000 rows, a request in a loop. |
| `two_at_once` | Two calls at the same time: a check and then a write, counters, limits, a job that starts before the last one ended. |
| `growth` | A table nothing ever cleans, an index nothing uses, what 100 households do to the free 500 MB. |
| `functions` | A function that stops halfway, no time limit, an answer the app doesn't expect, a count not given back after a failure, a job that fails without a trace. |

**Try:** the migration on last month's rows, line by line; a second run of each function while the first one waits; 100 households with 400 foods each.

**Blocking:** a migration that could fail or change rows wrongly on the hosted database; an order of deployment that breaks the app; a wait people would notice or a free limit reached, with the numbers.
