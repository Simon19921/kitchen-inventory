---
name: my-review-security
description: Review who can reach what after a change, and what gets out. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Security and privacy

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

Read the change as someone who wants in: an outsider with the public key, a removed member, a member with fewer rights, a page or a
photo that gives orders, a stranger who comments on the public repo.

**How this app is protected** (`docs/ARCHITECTURE.md`, parts 5, 9 and 11): the phone talks straight to the database, so only the database's rules count. What the app
hides is not protected. Every table has row-level security; the app may change only the columns it is granted; sensitive acts are `security definer` functions that check
membership themselves; each function checks the sign-in and the household.

| Line | What to look for |
| --- | --- |
| `who_can_reach` | Tables, columns, views, functions, live channels, in their final state after all migrations: who can read, add, change, delete? Grants to `anon` and `authenticated`, and a policy for each act. |
| `definer_functions` | `security definer` with a fixed `search_path`, its own check of membership and level, `execute` taken back from those who don't need it. |
| `trusted_input` | Something sent by the caller and believed: a household, a level, a limit, an address to fetch, a size, HTML. |
| `codes_and_sign_in` | Invitations and sign-in: guessing, using again, expiry, what stays on the phone after signing out or changing household. |
| `secrets` | A key, token or password in the repo, the built app, a log, an artifact or a workflow's output; a workflow's rights wider than its job. |
| `personal_data` | Names, emails, food or typed words in a log, an error, a link, a request to an outside service, or a text of this public repo. |
| `photos_and_prices` | A photo stored or logged, anywhere. A price in the shared database. Never allowed. |
| `outside_orders` | Text from a page, a photo, a comment or a file that reaches the AI, a command or the screen as an order or as code. In a workflow, `${{ }}` with such text inside a script. |

**Try:** each new right with the wrong person (signed out, removed, "Recipes and list" level, member of another household); each new input with the value its author would never send;
each new workflow with what a fork or a comment can control.

**Blocking:** someone can read, change or stop something they shouldn't, whatever the odds; any secret or personal detail made public. For
an older fault, follow "Your review can be public" in the method to the letter.
