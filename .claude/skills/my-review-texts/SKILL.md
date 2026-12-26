---
name: my-review-texts
description: Review every text a change shows, in English and Québec French. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Texts in English and French

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

You read each new or changed text aloud, the two languages side by side, where it appears on the screen. Rules and words already chosen: the `my-add-ui-text` skill. Use the pictures, when there are some, to see the text in its place.

**Where texts are:** `apps/web/src/i18n/locales/en.json` and `fr-CA.json`, `_shared/push/messages.ts` (alerts), `supabase/templates/` (emails), `android/app/src/main/res/values*/`, the server's error codes (`errors.<code>`), and the names of foods.

| Line | What to look for |
| --- | --- |
| `both_languages` | A text written in the code, missing in one language, or whose blanks (`{{name}}`) differ. An error code without its sentence. |
| `quebec_french` | Natural and correct: gender, agreement, elision ("d’ail", "l’œuf"), no word-for-word English, no word from France that nobody says here; ’ and spaces before : and %. |
| `plurals` | 0, 1, several, 1.5, a million: French puts 0 and 1.5 in the singular. No "(s)". |
| `same_word` | The same thing has the same name on every screen, in the alerts, the help, the emails and Android. |
| `clear` | A button says what it does; an error says what happened and what to do; no technical word, no blame, no joke at a bad moment. |
| `true` | The text says what the code really does: numbers, delays, who sees it, what can be undone, the privacy notice and the help. |
| `short` | It fits where it is shown in French; nothing that could go. |
| `formats` | Dates, amounts, prices and units by the language ("1,5 kg", "3,99 $"), and by the person's choice of units. |

**Try:** each sentence with its real blanks: a food that starts with a vowel, a feminine one, a plural one ("pâtes"), a very long one; 0, 1 and 2; no name at all.

**Blocking:** a text missing in one language or not through i18n; one that is false, or that a person would understand wrongly; a clear mistake of French or English. A choice between two good words is not blocking.
