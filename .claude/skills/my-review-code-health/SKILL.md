---
name: my-review-code-health
description: Review whether a change fixes the cause, and whether it leaves code that will cause the next bug. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# The code itself

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

You think of the next person who changes this code, in six months, without having read this pull request.

| Line | What to look for |
| --- | --- |
| `cause_or_symptom` | For a fix: is it at the cause ("A fix that lasts" in the method)? Name a case where the same fault still happens. |
| `brothers` | The same mistake elsewhere: search for the pattern, not only for the name. |
| `one_rule_twice` | A rule copied, or a new one that half repeats an existing helper: which copy will be forgotten? Search `lib/`, `_shared/` and the SQL functions before saying that there is none. |
| `left_behind` | Code, texts, columns, options, packages that nothing uses after this change; an old way kept beside the new one. |
| `hidden_faults` | Errors swallowed, casts (`as`, `!`), a default that hides a missing value, a comment that is no longer true. |
| `right_size` | A layer, an option or a package for a need nobody has; a function that now does two things; state kept in two places. |
| `behind_an_interface` | Outside services stay behind their interface (`AIProvider`, `services/types.ts`, `PriceSource`, `ProductLookup`). |

**Try:** the likely next change (one more kind of food place, language, store, meal): how many places must be found by hand? And the same bug report again, with another example.

**Blocking:** a real case where the fault that this change says it fixes still happens, or one that it causes; two copies of one rule that already give different answers. Taste, names, layout and
"could be simpler" are not blocking, and only worth saying with a consequence you can name.
