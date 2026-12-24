---
name: ki-ai-eval
description: Run and read the AI eval (Gemini on the golden photos and typed-update sentences) for this app, compare with the last result and record it. Use after changing a prompt, the Gemini provider, normalize.ts, the model order or the golden set, or when asked how well the photo recognition works.
---

# AI eval

Details: `ai/README.md`. The golden photos are the owner's fridge and pantry, so they live in the
owner's private repo `Simon19921/kitchen-inventory-private` (`golden/`, with `cases.json` and `LIST.md`), never in this public
repo (`ai/golden/` is ignored by git). Prepare new ones with `ai/prepare_golden.py` and add them
there. Never store or log app photos.

## From a cloud session (everything but photos)

The environment's proxy adds the Gemini key by itself; never ask for it or print it. It takes a few
minutes and writes its report at the end, so run it in the background to a file:

```bash
GEMINI_API_KEY=placeholder NODE_USE_ENV_PROXY=1 timeout 600 npm run -s ai:eval -- --only text
# --only text|recipes|check|ask|edit|flyer|list|photos; --cases "^site-" for some recipe or edit cases only (a pattern on their id)
```

Photos need the private repo's `golden/` copied into `ai/golden/` (ignored by git); remove them after.
The same parts, without photos, run by hand on GitHub in this repo's `ai-eval.yml`.

## Changing a prompt or a server function's answer

Change together: the prompt and its version, the schema, `normalize.ts`, the fake answers (`fake.ts`),
the eval cases for the new behaviour, the function tests. Run the parts of the eval that use that
prompt, before and after. Answers kept for the day must not outlive the change: check that the version
is part of what they are kept under.

## Photos: the full run in the private repo

By hand only. It checks out this repo's `main` (or the branch in
**app_ref**) and copies the golden photos in:

```bash
R=Simon19921/kitchen-inventory-private
gh workflow run ai-eval.yml -R $R                                # same settings as the app
gh workflow run ai-eval.yml -R $R -f together=true               # a case's photos in one request
gh workflow run ai-eval.yml -R $R -f medium_resolution=true
# other inputs: only (text|photos|recipes|all|workers|check|ask), text_models, vision_models, app_ref
gh run list -R $R --workflow ai-eval.yml --limit 3
```

To test a branch before merging, pass `-f app_ref=<branch>`.

Only one run waits in the queue (concurrency group `ai-eval`): a newer pending run cancels the
older one, so start the second comparison only after the first has started.

It uses the free Gemini key (`GEMINI_API_KEY` secret of the private repo). A full run sends 19
photo requests per model; the full Flash models allow only 20 requests a day, so they are left
out unless named in `vision_models`. If the session can't reach the private repo, ask the owner
to run it and paste the Summary.

## Read the report

The artifact download host is blocked from cloud sessions; read the report from the log:

```bash
gh run view <run-id> -R Simon19921/kitchen-inventory-private --log | sed -E 's/^[^\t]*\t[^\t]*\t[0-9TZ:.-]+ //' \
  | grep -E '^#|right|found|^\| '
```

- Typed updates: pass at 9 of 10 or better.
- Photos: pass on **Right** ≥ 80% (share of listed items that are correct or asked about,
  owner decision 2026-12-18). **Found** (share of the expected food listed) is tracked to improve.
- `ai_unavailable (...:503)` or timeouts are Google being busy, not a wrong answer; mention
  them and re-run before drawing conclusions.
- Results move by a few points between identical runs: call a change real only when it is
  larger than that or repeats.

## Compare and record

Compare with the last recorded result in `docs/PROGRESS.md` (search it, then `docs/archive/`, for "AI eval"). Record the run id, both numbers per model and the weak cases
in `docs/PROGRESS.md`; record a change of model order, resolution or pass mark in
`docs/DECISIONS.md` and `docs/SERVICES.md`. If a change makes Right drop below 80% or Found
drop clearly, say so and propose reverting it.

When a prompt changes, bump its version (files in `supabase/functions/_shared/ai/`): `PROMPT_VERSION`
in `prompts.ts` (photos, typed changes), or `RECIPE_PROMPT_VERSION`, `ASK_PROMPT_VERSION` or
`EDIT_PROMPT_VERSION` in `recipes/prompts.ts`, `recipes/ask.ts`, `recipes/edit.ts`. The app's model order is
`DEFAULT_VISION_MODELS` in `gemini.ts`; the Supabase secret `GEMINI_VISION_MODELS`, if set,
overrides it.
