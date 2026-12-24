---
name: ki-add-ui-text
description: Add or change any text shown in this app, in English and Québec French, through i18n (plurals, French grammar, typography, tests). Use whenever a screen, button, message, error, notification or AI-facing user text is added or changed.
---

# UI text, English and French

Every visible string goes through i18next; no text in components. Files:
`apps/web/src/i18n/locales/en.json` and `fr-CA.json`. The test "French has exactly the same
keys as English" (`apps/web/src/App.test.tsx`) fails if a key is missing on one side.

## Adding keys

- Group by screen (`inventory.*`, `scan.*`, `clear.*`, `errors.<ServiceError code>`). Reuse
  `common.*` (cancel, save, retry, loading) and `location.*` / `category.*`.
- Edit the JSON with a script or careful edits that keep the existing order and 2-space
  format, and add both languages in the same change.
- Plurals: `key_one` and `key_other`, called with `{ count }`. French uses `_one` for 0 and 1.
- Don't build sentences from pieces. When French grammar changes with the noun (le/du,
  à la/au), add a key per form, for example `clear.place.freezer` = "le congélateur" and
  `clear.from.freezer` = "du congélateur".

## Québec French

- Words used in Québec: déjeuner (breakfast), dîner (lunch), souper (supper), frigo,
  congélateur, garde-manger, courriel, magasiner, épicerie, aliment (food item).
- Vous for the user, sentence case, short and plain.
- Typography: « guillemets » with spaces inside, a space before ? ! : ; (non-breaking where
  possible), the typographic apostrophe ’, and "e.g." becomes "ex.".
- English uses curly quotes “ ” and the apostrophe ’ too.

## Write for the owner and testers

Plain words, no jargon (no "sync", "RLS", "token" in the UI). Say what happens and what the
user can do next. Errors come from `errors.<code>`; add a code there when a new
`ServiceError` code appears.

## Test it

- App tests find elements by their visible English text (`getByRole('button', { name: … })`),
  so a text change usually needs a test update; add one French test for new screens with
  plurals or grammar forms.
- Run `npm test`, then the accessibility audit in both languages (`ki-local-stack` skill), and
  look at a French screenshot: French is about 20% longer, check buttons don't wrap badly.
