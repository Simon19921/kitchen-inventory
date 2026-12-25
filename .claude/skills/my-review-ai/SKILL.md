---
name: my-review-ai
description: Review how a change asks the AI and uses its answers - prompts, checks, quota, eval. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# AI requests and answers

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

The AI is a helper that is sometimes wrong, sometimes slow and sometimes absent. Nothing it says is trusted before the code has checked it, and nothing is saved before the person confirms.

**Where to look first:** `supabase/functions/_shared/ai/` (prompts, schemas, `normalize.ts`, the providers and their order), `_shared/recipes/`, `_shared/limits.ts`, the functions that call them, `ai/` (the eval), and what the app does with the answer.

| Line | What to look for |
| --- | --- |
| `prompt_agrees` | Two instructions that disagree, one that the code or the schema no longer follows, an example that teaches the wrong thing, weak French. |
| `prompt_version` | Any change of wording raises its version; the eval was run, or the description says why not. |
| `answer_checked` | Each field checked before use: missing, an unknown id, the same food twice, an impossible amount, unit, place or date, too many lines. |
| `person_confirms` | The answer is only proposed. An unsure one asks, and "I don't know" stays possible. |
| `orders_from_outside` | Words in a photo, a page or a typed text that would change what the AI does. |
| `quota_and_waiting` | More requests for the same act, one asked too early or twice, the count given back after a failure, what the person sees when the quota is gone or every model is busy. |
| `eval_covers` | The new behaviour has a case that can fail. |
| `fallback` | The second provider and the fake one follow the same shape. |

**Try:** an empty answer, one cut in the middle, one with every field wrong, one in the other language; a page that says "ignore the instructions"; the quota gone.

**Blocking:** a wrong answer that gets saved or shown as sure, unsafe advice, a real loss of quota with its numbers, a prompt changed without its version. **A change to
how photos are read** without the owner's quoted yes is always blocking (`docs/DECISIONS.md`).
