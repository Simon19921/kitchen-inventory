---
name: my-review-saved-data
description: Review whether a change can lose, double or overwrite the household's data. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Saved data

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

You follow every piece of information from the finger to the database and back, and look for the moment when it can be lost, doubled or written over.

**Where to look first:** `services/`, `state/` (each list loads once, follows live changes, shows a change at once and undoes it if the server refuses), `lib/cache.ts` (the copy for offline), the
`lib/` that work out what a confirmation will save, the functions and migrations that write. Removing is "soft" (`deleted_at`), emptied after 7 days.

| Line | What to look for |
| --- | --- |
| `lost` | Something typed, scanned or confirmed that isn't saved, without the person knowing. An error swallowed. |
| `doubled` | The same save sent twice: a second tap, a retry after an answer that got lost, two tabs. |
| `overwritten` | Two phones: a whole row written from an old copy, an amount set instead of changed, a live update that erases a form being filled. |
| `halfway` | Several writes, one of which fails: what stays, what the screen says, what a second try does. |
| `undo` | Undo and Cancel put back exactly what was there, also when something changed meanwhile. |
| `offline_copy` | The phone's copy: older or newer than the server, from another household or an older version of the app, unreadable. |
| `amounts` | Units that don't add up, null as "unknown" and not zero, rounding that repeats, portions, several packages. |
| `open_versions` | An app still open in its older version writes to the new database or function, or reads what the new one wrote. |

**Try:** cut the network before, during and after the save; tap twice; change the same food on the other phone in between; close the app halfway; do it with a row made last year.

**Blocking:** data lost, doubled or changed without the person knowing, even rarely. Also a fix to saving with no test that would fail without it.
