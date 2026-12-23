# M10 plans that are built (archive)

Taken out of [`../PLANS-M10.md`](../PLANS-M10.md), with their section numbers. The questions at the end were all answered on 2026-12-18.

## 2. One person in several households

> **Built and live 2026-12-18** (branch `m10-households`). See `docs/PROGRESS.md`. One change from this plan: alerts stay one notification per morning, naming each item's household.

### What it means
Today a person belongs to exactly one household; the database enforces it. With this feature, one person can be in several, for example:
- their own household and their parents' (to help with the parents' shopping list, or check what's in their fridge);
- a cottage or a second home with its own fridge;
- a family member helping someone else's household set up.

Each household stays completely separate: its own inventory, list, recipes, stores, AI limits and members. The person switches between them.

### What it adds
- **Switch household** at the top of Home, and in More → Household: the list of your households, with a check mark on the one shown.
- **Join another household** with an invite, without leaving yours.
- **Create another household**, for a cottage, for example.
- Morning alerts for the items expiring in each household, with the household's name when you have more than one.
- Leaving or deleting one household doesn't touch the others.

### Design
- **Database:** remove the "one household per user" rule and allow at most 5 households per person. The security rules don't change: they already check membership for each household, so being in two households gives access to exactly those two.
- **Which household is shown is chosen on each phone**, and every request says which household it's for. Two phones of the same person can show different households without mixing anything (the AI limit, the recipe ideas and the export always go to the household on screen). The server checks that the person is a member of that household every time.
- **Functions that today find "your household":** joining, leaving, deleting, the AI limits, recipe ideas, links, photos, typed changes. Each takes the household explicitly. Until the app sends it, a person with only one household keeps working as before, so the update is safe while phones reload.
- **Joining a second household:** the same invite link and code as today. Creating another household doesn't need the one-time "Share the app" code once the person already belongs to a household (they were already invited once); still at most 5.
- **The app:** a household list loaded at sign-in, the current household remembered on the phone, and everything (inventory, list, recipes, live updates, caches) reloaded on switch. Each household's data is already cached under its own key.
- **Alerts:** one morning notification per household with items expiring, named when there are several.

**Done when:** a person in two households switches between them, and each shows only its own inventory, list and recipes. A change in one doesn't appear in the other. The database tests show a member of A only (not B) still can't read B. Leaving A keeps B.

**Cost:** free. **Effort:** medium: database, five functions, app screens, tests. **Risk:** touching who sees what, so every function and rule gets a database test (member of A only, member of both, member of neither).

**Needs the owner:** nothing to build it (owner OK 2026-12-18: "assuming you can do it on your own, do so"). Merging it needs the owner's OK, then a phone check.

---

## 5. Automatic backups (new, recommended)

### Why it matters
Supabase's free plan keeps **no backups** (`docs/SERVICES.md`). If something went wrong (a bad deletion, a mistake in a migration, the project paused and lost), everything would be gone except what someone exported by hand.

### What it adds
- A copy of the whole database every week, kept for 90 days, encrypted with a passphrase only the owner knows.
- A written restore procedure, tested once on the local stack.
- Nothing changes in the app itself.

### Steps
1. A weekly GitHub Actions job (about 1 minute a week, about 4 of the 2,000 monthly minutes):
   - dumps the database with `supabase db dump`, using the same password as the deploy;
   - encrypts the copy with the owner's passphrase (`age`, a standard tool);
   - keeps it as a private artifact for 90 days.
2. A restore script, tested on the local stack with a real backup.
3. A note in the README: where backups are, how to restore.

**Done when:** a backup from the live project restores into the local stack with every household's data.

**Cost:** free. **Effort:** small (half a day). **Needs the owner:** one new GitHub secret, `BACKUP_PASSPHRASE`, made up and kept somewhere safe (a password manager). Without it a backup can't be opened.

---

## 6. Barcode scanning (new, useful)

### What it adds
For pantry items with a barcode (cans, boxes, sauces, cereal), point the camera at the barcode: the app fills in the name, brand, category and size. It's faster and more exact than a photo of a shelf, and uses **no AI request**.

### How
- The phone's camera reads the barcode in the app. Chrome on Android has a built-in reader; Safari on iPhone needs a small free library (`zxing-wasm` or similar), loaded only on that screen.
- **Open Food Facts** looks up the product. It's a free, open food database whose API is meant for apps like this (open licence, attribution required, an honest app name in each request). Québec products are well covered; store brands less so.
- Unknown barcode: the app asks for the name once. Optionally, the household's own barcodes are remembered (no prices).

**Done when:** scanning 10 pantry items adds 8 or more with the right name, without typing.

**Cost:** free. **Effort:** small to medium. **Needs the owner:** allowing the Open Food Facts host in the cloud environment's network settings (a one-time approval), and an OK to build.

---

## 6b. Member rights (owner request 2026-12-18)

### What it means
Today a household has one owner and members who can do everything except remove people or delete the household. The owner wants levels: someone with the same rights as the owner without being the owner, and people who can ask for recipes without changing the settings or the inventory. The owner (or a manager) can also rename members.

### The levels
| | Owner | Manager | Member | Recipes and list |
|---|---|---|---|---|
| See the inventory, the list, recipes | ✓ | ✓ | ✓ | ✓ |
| Ask for recipes, save, star, "Don't suggest again" | ✓ | ✓ | ✓ | ✓ |
| Use the shopping list (add, tick, remove) | ✓ | ✓ | ✓ | ✓ |
| Change the inventory: add, edit, remove, scan photos, typed changes, "I made it" | ✓ | ✓ | ✓ | — |
| Household settings: name, diet, food-name language, recipe sites, stores | ✓ | ✓ | — | — |
| Invite people, share the app, change levels, rename and remove members | ✓ | ✓ (never the owner) | — | — |
| Delete the household, hand over ownership | ✓ | — | — | — |

- **Fixed levels, not one switch per right:** four choices with one line each are easy to understand on a phone; switches per right can come later if a real need shows up.
- **Nobody loses anything on the day it ships:** today's members become **managers** (they can already change settings and invite). New people join as **members**; the owner or a manager changes it after.
- **Handing over ownership:** the owner picks another member, who becomes owner; the old owner becomes manager. There is always exactly one owner.
- **Renaming:** a name chosen for this household only (the person may be in other households under their own name). Owners and managers can rename anyone; the name falls back to the person's own name when cleared.
- **Each person's own settings** (their language, alerts, color, leaving) never depend on the level.

### How it shows
- More → Household: each member shows their name and level. An owner or manager taps a member to open a small panel: the name field, the four levels as a choice with one line each, Remove. The owner also sees "Make owner".
- "What can each level do?" opens the table above.
- What a level can't do is hidden or greyed with one line saying why ("Only the owner or a manager can change this"). For example, a "Recipes and list" person sees no Add or Scan button and the inventory without edit buttons.

### Rules in the database (the app only hides buttons; the server decides)
- `household_members.role` becomes owner, manager, member or recipes, and `household_members.display_name` is the name for this household.
- Helper functions `can_edit_inventory(household)` and `can_manage_household(household)` replace "is a member" in the write rules: inventory (add, change), household settings, recipe sites, stores, invitation codes.
- The photo and typed-change limits are taken only for people who can change the inventory (`use_ai_quota`), so a "Recipes and list" person can't use the AI to change the inventory.
- New functions `set_member_role` and `set_member_name` check the caller's level; a manager can never change or remove the owner; only the owner can hand over ownership.

**Done when:** each level can do exactly what the table says, checked by database tests (allowed and refused for each level) and app tests for what each level sees.

**Cost:** free. **Effort:** medium.

---

## 6c. Settings in sections (owner request 2026-12-18: "one big page... finding something is getting harder")

**Today.** More is one long page (about 18 phone screens) with every card open: household, preferences, recipes, stores, alerts, sharing, privacy, account.

**Plan.** More becomes a short menu: one row per section, each with an icon, its name and what is set now, so most questions are answered without opening anything. A row opens the section on its own page, with a back arrow to the menu. Rows are grouped like Android's own settings:

| Group | Row (page) | What the row shows | Inside |
| --- | --- | --- | --- |
| Shared with your household | **Household** (`/more/household`) | "Our home · 2 members" | Members and their **Manage** panel, invite, rename, leave; your other households; Share the app (owner and managers) |
| | **Food and recipes** (`/more/food`) | "Food names: English · vegetarian" | Language of food names, dietary preference, recipe sites, hidden recipes |
| | **Stores** (`/more/stores`) | "3 stores" | The household's stores |
| Just for you | **Language, color and units** (`/more/look`) | "English · Blue · Metric" | App language, color, units |
| | **Expiry alerts** (`/more/alerts`) | "On for this phone" / "Off on this phone" | Alerts on this phone, time, days before |
| You and your data | **Privacy and your data** (`/more/privacy`) | | What is kept, export, delete |
| | **Account** (`/more/account`) | the email, or "Guest, no email" | Email, sign out |

- The offline notice shows on the menu and on every section.
- Links into settings go straight to their section: the household name on Home → Household; "See the invitation" → Household; Price Check without stores → Stores.
- The back arrow always returns to the menu, even when a section was opened from a link.
- Nothing about each card changes: same cards, same wording, same rules by level. Members who can't change a section still see it (read-only, with the existing note).
- Design review (frontend-design skill): plain row names ("Language, color and units", not "Preferences"); one card per group with divided rows; group headings only where they tell who a setting is for; no repeated title inside a section page; summaries keep the app's existing " · " separator for consistency.
- Why pages rather than folding sections (accordions): one thing on screen at a time, the phone's back gesture works, a link can open a section, and each page stays short. Search isn't needed with 7 rows.

## 7. Smaller ideas (owner, 2026-12-18: "implement them all"; the first six are built)

| Idea | What it gives | Effort |
|---|---|---|
| **Running low → shopping list** | Marking milk, eggs or butter as used up (or "running low") offers to add it to the list; a "regulars" list re-adds weekly basics | Built 2026-12-18 (m10-next) |
| **Tick off bought items after a groceries photo** | After a groceries scan, items on the list with the same name are ticked off (already in the backlog) | Built 2026-12-18 (m10-next) |
| **Cooking mode** | Big text, screen kept awake while cooking (Wake Lock, supported by both phones); since 2026-12-19 every step on one page, ticks and step timers | Built 2026-12-18 (m10-next), redone 2026-12-19 (night-work) |
| **Scale a recipe** | 2, 4, 6 servings: amounts adjust, and so does "what is missing" | Built 2026-12-18 (m10-next) |
| **What we threw away** | A "thrown out" button next to "used up"; a monthly line on Home ("3 items thrown out this month, 21 used") to see progress on the app's goal, waste less | Built 2026-12-18 (m10-next) |
| **Week plan** | Pick suppers for the week from ideas and favorites; their missing items go on the list at once. **Plan with the AI** fills chosen days and meals from the inventory, with leftovers for workday lunches | Built 2026-12-19 (ui-polish; generator live since 2026-12-19) |
| **Morning email digest** | The expiry alert by email, for anyone without notifications (also the iPhone fallback) | Not built: owner, 2026-12-19, "just notifications is enough" |
| **Receipt photos** | On hold (owner, 2026-12-17): see `docs/BACKLOG.md` | Medium |

---

## Open questions for the owner (2026-12-18, after the whole-app review)

Answered by the owner on 2026-12-18; what was done is noted after each.

1. **Shopping list language.** Owner: yes. **Built** (branch `m10-next`): recipe ingredient names follow the household's language when it differs from the person's, so Add missing puts lines in the inventory's language.
2. **Changing the household's language.** Owner: yes. **Built** (`m10-next`): the change offers to translate the saved names (inventory, list, regulars) in one AI request, each new name checked before renaming.
3. **Removed items deleted for good after 7 days** (owner: "a week max"; the mark is for live updates on the other phones and for Undo). **Live.**
4. **Backups** (plan 5). Owner asked what it is for. Answer: Supabase's free plan keeps no copy of the database. The backup would be a weekly encrypted copy of the whole database (inventory, lists, recipes, households) kept 90 days in GitHub. It protects against a mistaken deletion (a household deleted by accident), a bad update, or losing the Supabase project (a free project paused and never restored). Only your passphrase opens it. **Done:** the owner added `BACKUP_PASSPHRASE`; the weekly encrypted backup is live since 2026-12-18 (restore tested on the local stack, see DECISIONS "Weekly backup").
5. **Smaller ideas** (plan 7). Owner: "implement them all". **Built** (`m10-next`): servings, cooking mode, running low, why an item leaves with a monthly count, regulars, the list ticked after a groceries photo.
6. **Barcodes** (plan 6). Owner asked what it is. Answer: scan the barcode on a package with the phone's camera, and the product's name, brand and size come from Open Food Facts, a free shared food database, with no AI request. Useful for packaged food the photo can't read well. **Done:** built and live since 2026-12-18 (Open Food Facts, no AI request).
7. **iPhone** (plan 1). Owner: "Hein?" Answer in plain words: the app is made for Android first. To make sure it also works on an iPhone, someone with an iPhone needs about 20 minutes to install it from Safari and follow a short list of steps (sign in, photo, alerts, recipes), then tell me what looked wrong. *Without it: iPhone fixes wait.*
8. **Phone checks.** Owner: "I'll validate this later, give me concrete detailed steps". **Done:** [`docs/PHONE-TESTS.md`](../PHONE-TESTS.md).
