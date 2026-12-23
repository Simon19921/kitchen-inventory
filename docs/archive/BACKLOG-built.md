# Backlog entries that are done (archive)

## Owner test: joining with the invitation code (added 2026-12-18, not urgent)

The feature is live since 2026-12-18 and passes all automated tests; this is the real-phone check, for whenever it suits.

1. More → Household → Share the invite, sent to a second phone.
2. On that phone: open the link, install the app, open it, tap **Continue with my invitation**, type a name, tap **Join household**. No email should be asked.
3. Still on that phone: More → Account → add an email, type the code from the email (check spam). It should then say "Signed in as …".
4. Sign out, then sign in again with that email: the household is still there.

## Owner test: a real groceries photo (M6, added 2026-12-18, when photos exist)

No grocery photos for now (owner, 2026-12-18). M6 is built and tested with the existing fridge photos and stand-in AI answers. Its last "Done when" check (a real groceries photo updates the inventory after confirmation) and the grocery accuracy run in the AI eval wait for 3 to 5 real photos of groceries on the counter after shopping. Nothing after M6 depends on them.

## Store receipts → inventory (requested 2026-12-17; **built** 2026-12-18, see PROGRESS)

**Request:** photograph a grocery receipt; the app reads it and proposes the new food that was bought.

**Where it fits:** the Spec already has receipts in Grocery mode (Phase 2, **M6**: "photo of groceries or receipt produces proposed inventory updates"). It can be moved earlier if the owner wants.

**Design notes, for when it starts**
- Same photo flow and review screen as M3: resize, one AI request, propose adds (or updates of matching items), the user confirms; nothing saved without confirmation.
- Québec receipts use short French abbreviations ("LAIT 2% 2L", "BAN ORG"); the prompt expands them into item names and categories, and asks when unsure.
- Non-food lines (soap, bags, deposits, taxes) are left out or flagged.
- Prices printed on the receipt are ignored and never stored (no prices in the shared database).
- Privacy: the Spec (section 9) says only food photos go to Gemini. A receipt can also show the store address, the last digits of a card and a loyalty number. Plan: warn before the first receipt scan, suggest framing only the item lines, and say so in the privacy notice. Owner to confirm.
- Quota: one receipt is one AI request.
- Testing: add 3–4 real receipts (Métro, Super C, Maxi, IGA) to the golden set.

## Seasonal and special-occasion recipes (requested 2026-12-17; built in M10 on branch `m10-seasonal`, see PROGRESS)

**Request:** recipe suggestions that follow the time of year and special occasions (Christmas, etc.), as an extra filter or a section on the Recipes tab.

**Design notes, for when it starts**
- Builds on M5's default suggestions and filters: an "occasion" filter, with the current season or upcoming holiday suggested automatically from the date.
- Québec occasions to consider: Christmas / Réveillon, New Year, sugar shack season (temps des sucres), Easter, Thanksgiving (Action de grâce, October), summer barbecue.
- Same rules as other recipes: inventory first, missing items listed, time and difficulty shown.

## Idea: tick bought items off the shopping list (**built** 2026-12-18, see PROGRESS)

After a groceries scan, items on the shopping list with the same name could be offered for ticking off. Not in the Spec; it would fit M7 (full shopping list). Waiting for the owner.
