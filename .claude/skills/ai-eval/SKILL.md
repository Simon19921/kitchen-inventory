---
name: ai-eval
description: Run and read the AI eval (Gemini on the golden photos and typed-update sentences) for this app, compare with the last result and record it. Use after changing a prompt, the Gemini provider, normalize.ts, the model order or the golden set, or when asked how well the photo recognition works.
---

# AI eval

Details: `ai/README.md`. Golden photos and expected food: `ai/golden/cases.json` (readable copy
`ai/golden/LIST.md`, regenerated from it). The photos are the owner's: food only, no people,
no metadata; prepare new ones with `ai/prepare_golden.py`. Never store or log app photos.

## When it runs

The **AI eval** workflow runs by itself on pushes that touch `ai/**`,
`supabase/functions/_shared/ai/prompts.ts`, `gemini.ts`, `normalize.ts` or the workflow. Run it
by hand for comparisons:

```bash
gh workflow run ai-eval.yml --ref <branch>                       # same settings as the app
gh workflow run ai-eval.yml --ref <branch> -f together=true      # a case's photos in one request
gh workflow run ai-eval.yml --ref <branch> -f medium_resolution=true
# other inputs: only (text|photos), text_models, vision_models
```

Only one run waits in the queue (concurrency group `ai-eval`): a newer pending run cancels the
older one, so start the second comparison only after the first has started.

It uses the free Gemini key (`GEMINI_API_KEY` repository secret). A full run sends 19 photo
requests per model; the full Flash models allow only 20 requests a day, so they are left out
unless named in `vision_models`.

## Read the report

The artifact download host is blocked from cloud sessions; read the report from the log:

```bash
gh run view <run-id> --log | sed -E 's/^[^\t]*\t[^\t]*\t[0-9TZ:.-]+ //' \
  | grep -E '^#|right|found|^\| '
```

- Typed updates: pass at 9 of 10 or better (currently 14/14).
- Photos: pass on **Right** ≥ 80% (share of listed items that are correct or asked about,
  owner decision 2026-12-18). **Found** (share of the expected food listed) is tracked to improve.
- `ai_unavailable (...:503)` or timeouts are Google being busy, not a wrong answer; mention
  them and re-run before drawing conclusions.
- Results move by a few points between identical runs: call a change real only when it is
  larger than that or repeats.

## Compare and record

Compare with the last recorded result in `docs/PROGRESS.md` (latest: prompt v2, 3.1
Flash-Lite 82% right, 76% found). Record the run id, both numbers per model and the weak cases
in `docs/PROGRESS.md`; record a change of model order, resolution or pass mark in
`docs/DECISIONS.md` and `docs/SERVICES.md`. If a change makes Right drop below 80% or Found
drop clearly, say so and propose reverting it.

When the prompt changes, bump `PROMPT_VERSION` in `prompts.ts`. The app's model order is
`DEFAULT_VISION_MODELS` in `gemini.ts`; the Supabase secret `GEMINI_VISION_MODELS`, if set,
overrides it.
