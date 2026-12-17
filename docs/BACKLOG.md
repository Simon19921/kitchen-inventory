# Backlog

Ideas on hold. Nothing here is built until the owner asks for it.

## Store receipts → inventory (requested 2026-12-17, on hold)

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

## Seasonal and special-occasion recipes (requested 2026-12-17, later phase)

**Request:** recipe suggestions that follow the time of year and special occasions (Christmas, etc.), as an extra filter or a section on the Recipes tab.

**Design notes, for when it starts**
- Builds on M5's default suggestions and filters: an "occasion" filter, with the current season or upcoming holiday suggested automatically from the date.
- Québec occasions to consider: Christmas / Réveillon, New Year, sugar shack season (temps des sucres), Easter, Thanksgiving (Action de grâce, October), summer barbecue.
- Same rules as other recipes: inventory first, missing items listed, time and difficulty shown.
