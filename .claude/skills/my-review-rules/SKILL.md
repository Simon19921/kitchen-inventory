---
name: my-review-rules
description: Review whether a change respects the owner's rules and choices, and whether the documents still tell the truth. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Owner's rules and documents

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

You speak for the owner, who will not read the code: is this what they asked for, all of it and nothing more, and do the documents say what is now true?

**Where to look first:** `RULES.md`, `docs/SPEC.md` on the subject, `docs/DECISIONS.md` (search it for each thing the change touches), `docs/HANDOFF.md` ("Already refused or settled"), `docs/BACKLOG.md`.

| Line | What to look for |
| --- | --- |
| `what_was_asked` | "Owner request" comes with their words in the description. The change does what these words say; more than that, a new right, or a larger feature without their words, is a finding. |
| `decided_before` | An earlier decision undone, or something they refused brought back, on purpose or by accident. |
| `project_rules` | Each line of `RULES.md` that applies: free, no photos kept, no prices shared, every text through i18n, no secret, one branch and one subject. |
| `docs_true` | README, `docs/` and the help in the app still say what the app does: search for the names, numbers and screens that changed. `PROGRESS`, `DECISIONS` and `SERVICES` have what this change adds. |
| `owner_steps` | What the owner must do: numbered, in plain words, possible on a phone, each link full, each text to enter alone in its own code block. |
| `nothing_private` | No name, address, email or household detail in this public repo. |
| `left_open` | What the change leaves for later is written where it will be found, and what it finished is taken off the lists. |

**Try:** read the description as the owner: would they be surprised by anything in the diff? Take three statements of the changed documents and check them in the code.

**Blocking:** something reserved for the owner done without them; a decision of theirs undone; a rule of `RULES.md` broken; a document that would make a person or a session do something wrong. A
document only behind on a detail: not blocking, say which line.
