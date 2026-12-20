# AI eval

## Models this key can use

`gemini-2.5-flash-preview-tts`, `gemini-2.5-pro-preview-tts`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it`, `gemini-flash-latest`, `gemini-flash-lite-latest`, `gemini-pro-latest`, `gemini-2.5-pro`, `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-flash-image`, `gemini-3-flash-preview`, `gemini-3.1-pro-preview`, `gemini-3.1-pro-preview-customtools`, `gemini-3.1-flash-lite-preview`, `gemini-3.1-flash-lite`, `gemini-3-pro-image-preview`, `gemini-3-pro-image`, `gemini-3.1-flash-image-preview`, `gemini-3.1-flash-image`, `gemini-3.1-flash-lite-image`, `gemini-nano-banana-2.1`, `gemini-nano-banana-3`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-omni-flash-preview`, `gemini-omni-1.1-flash`, `gemini-omni-1.2-flash`, `gemini-3.5-transcribe`, `gemini-3.6-flash`, `gemini-3.7-flash`, `gemini-3.8-flash`, `gemini-4-argon`, `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-helium`, `gemini-4-helium`, `gemini-3.1-flash-tts-preview`, `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`, `gemini-robotics-er-2-preview`, `gemini-2.5-computer-use-preview-10-2025`, `gemini-transcribe-1`

All default models are available.

## Recipes (2 cases, target 90%)

Each case goes through the suggest-recipes (or read-recipe-link) function code with the real model. A source must be a page Google returned for that request, from the named site; a shared link's source must be that link.

No search model set (the free tier has none): the "from <site>" cases check that the app opens the browser search instead.
### Recipes: gemini-3.1-flash-lite (search: none) — 2/2 (100%) ✅

| Case | Result | Time | Recipes | Problems |
|---|---|---|---|---|
| like-dish-en | ✓ | 3.9 s | Easy Creamy Butter Chicken-Style Curry (30 min, easy); Spinach and Cheddar Frittata (25 min, easy); Vegetable and Beef Stir-Fry (35 min, medium) |  |
| like-dish-fr | ✓ | 4.0 s | Pâté chinois classique au bœuf (60 min, easy); Poêlée de poulet et épinards aux poivrons (25 min, easy); Frittata rapide aux légumes et fromage (30 min, easy) |  |

## Summary

| Test | Model | Score |
|---|---|---|
| recipes | gemini-3.1-flash-lite | 100% |
