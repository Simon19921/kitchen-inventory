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

## A separate AI quota for each household (owner question 2026-12-17, information for later)

**Question:** add family members as separate households, without them using the owner's AI requests, so each household has its own setup.

**Today:** each household already has its own daily counts (30 photo requests, 60 typed changes). But the Gemini free quota belongs to one Google project (the owner's key) and is shared by every household: about 20 requests a day on each Flash model, then 500 a day on each Flash-Lite model. The daily counts split that pool fairly; they don't add to it. Everything else (Supabase, Cloudflare, Brevo) has room for dozens of households on the free tiers.

**Options**

| Option | How | Cost | Effort |
| --- | --- | --- | --- |
| A. Keep the shared key (now) | Per-household daily counts | Free | None. Fine for a few households; with many active ones the shared pool runs out by evening |
| B. Each household brings its own free key | In Settings, a household pastes its own Google AI Studio key (about 5 minutes with a Google account). It is stored encrypted on the server (Supabase Vault), never sent back to phones; the functions use that household's key, and the shared key only if it has none | Free for everyone; each household gets the full free quota | Small: one milestone-sized task (Settings screen, encrypted storage, functions pick the key, tests). No change of stack |
| C. Paid AI, paid by the owner or charged to households | Turn on billing on the Google project (with a budget cap) and raise the limits; to charge households, add payments (for example Stripe) | Flash-Lite costs a fraction of a cent per request: a family likely well under 1 USD a month. Paid tier also means Google doesn't use the photos to train | Paying yourself: small. Charging others: large (payments, privacy policy, terms, taxes); it becomes a product (M10 product readiness) |

**Suggestion if it is ever needed:** B. It keeps the app free, gives each household its own limits and its own privacy terms with Google, and fits the current stack. The cost is a few minutes of setup per household, with a guide in the app.
