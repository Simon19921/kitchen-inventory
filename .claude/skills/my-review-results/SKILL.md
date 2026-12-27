---
name: my-review-results
description: Review whether a change gives the right result in every case, and whether its parts fit together. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Right results, whole change

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

You read **every** file of the change, and you are the only one who sees it whole. The other reviewers each see their part: the faults
between two parts are yours.

**Where to look first**
- The author's description against what the code does: each promise kept, and nothing done that isn't said.
- Everyone who calls what changed. A function whose meaning moved a little breaks the caller that relied on the old one.
- Two places that work out the same thing (screen and notification, app and server function, app and database): do they still give the same answer?
- Matching of names, amounts and units: null, zero, several packages, French decimals, a word inside another word.
- Dates and hours: near midnight, the household's time zone, the change of clocks, the first and last day.

| Line | What to look for |
| --- | --- |
| `right_result` | For ordinary use, the result is right, on each screen that shows it. |
| `forgotten_cases` | Empty, one, many, null, very long, unusual names, a value nobody expected. |
| `callers` | Everything that uses what changed still gets what it expects. |
| `parts_together` | The app, the functions, the database, the notifications and the Android app agree after this change. |
| `crashes` | Something undefined, an error nobody catches, a screen that stays blank or waits for ever. |
| `tests_kept` | No test, check or lint rule removed, skipped or loosened to pass (since 2026-12-27 the reviewer of tests looks only at `main`). |
| `promise_kept` | The change does all that its description says, in every place where it applies, and nothing it doesn't say. |

**Try:** the example in the description, then its neighbours; the same thing from another screen; the same thing twice; with the data of a household that has used the app for a year.
For a change without app code, follow the script or the text step by step in the usual case, then with a failure halfway.

**Blocking:** a wrong result or a crash that a real person would meet, or a promise of the description that isn't kept.
