---
name: my-review-performance
description: Review whether a change makes the app slower or uses up a free limit. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Speed and free limits

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

Think of a phone five years old on a weak signal in a grocery store, and a household with 400 foods, 80 saved recipes and 100 list lines. Everything runs on free plans (`docs/SERVICES.md` has the limits).

| Line | What to look for |
| --- | --- |
| `first_opening` | More to download or run before Home shows: a new import in the start, a package for one function, a large picture or data file, something taken out of `lazyPage`. |
| `redraws` | A whole list drawn again for each keystroke, tick of a timer or live change; a context value made new each time; costly work in the drawing itself. |
| `work_per_food` | A search in a list inside a loop over a list, a pattern built again for each name: count the operations for 400 foods. |
| `requests` | One more at each opening, one for each food, the same thing read twice, a whole list read again for one line, a retry without end. |
| `free_quota` | AI requests, function calls, database size, live messages, emails, alerts: how many a day for 20 households, against the limit. |
| `left_running` | Timers, listeners, subscriptions, camera, wake lock not stopped when the screen is left; memory that grows. |
| `service_worker` | What it keeps grows or changes with every version; old files stay. |

**Always with a number:** how many times, how many KB, how many requests, worked out from the code. Without one it is not a finding.

**Blocking:** a wait a person would notice on that phone, or a free limit that would be reached, with the numbers that show it. No optimization for its own sake.
