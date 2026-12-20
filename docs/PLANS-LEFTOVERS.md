# Leftovers and what you ate: four features

Owner request, 2026-12-19. The four points from the owner's note:
1. Leftovers reminder
2. What you ate reminder
3. Restaurant mode, with leftovers
4. Leftovers for lunch, no cooking

**Status:** described here. Built on the branch `leftovers-base` (2026-12-20, not merged): **Any leftovers?** after I made it (1a, without the Leftovers shortcut in Add item) and **Leftovers to eat** on Home (1b, without the extra notifications). The rest is not built. The open questions at the end each have a suggested answer. The build waits for the owner's go-ahead.

The four features share one idea: **leftovers become real food in the inventory**, with their own short keeping time, so the app can remind you, plan with them and count them. Section 0 describes that shared base. Sections 1 to 4 describe each feature.

---

## 0. The shared base: a leftover is an inventory item

### What the app has today
- **A "Leftovers" category.** Food in this category keeps 3 days in the fridge, 60 days in the freezer, 1 day out (the shelf-life table, USDA FoodKeeper and Health Canada). Typing "soup", "cooked rice" or "lasagna" already gets this category.
- **"I made it" on a recipe card.** It takes the ingredients out of the inventory, after a review. It doesn't add anything back, so the leftovers of a meal are never in the inventory unless someone adds them by hand.
- **The week plan.** The AI can make suppers bigger for the next workday's lunch: the lunch line is marked "Leftovers from the day before". But nothing checks that the leftovers really exist.
- **Morning expiry alerts.** They cover every item, so a leftovers item added by hand is already included.

### What changes
A **leftovers item** is an ordinary inventory item with a few extra details:

| Detail | Example | Why |
| --- | --- | --- |
| Name | "Leftovers: Beef chili" / « Restes : Chili au bœuf » | Easy to spot in the inventory and in alerts |
| Category | Leftovers | Uses the leftovers keeping time |
| Amount | 2 portions | Portions are what people count for leftovers |
| Place | Fridge (or Freezer) | Freezing leftovers pushes the date to 2 months |
| Made on | The day it was cooked or brought home | The keeping time counts from that day |
| Comes from | The saved recipe, the restaurant, or nothing | Opens the recipe card, and counts "This month" |

The expiry date is set the same way as for any food. It is estimated from the category and the place (3 days in the fridge), and anyone can change it.

**Database change:** one migration adds two optional columns to `inventory_items`:
- `leftover_of`: the saved recipe it came from (set to empty if that recipe is deleted);
- `leftover_source`: `cooked` or `restaurant`.

No new table. Live sync, offline reading and the security rules work as they do today. The column is visible only to the household.

**Portions** use the existing unit field ("portion" / « portion »), so the amount box, the review and "I made it" already handle them.

---

## 1. Leftovers reminder

**Goal:** leftovers get eaten before they go bad, instead of being found a week later.

### 1a. Adding the leftovers (after cooking)
After **I made it** → **Update the inventory**, the card asks one more question:

> **Any leftovers?** [ None ] [ 1 ] [ 2 ] [ 3 ] [ 4+ ] portions · Fridge / Freezer

- The suggested number is the recipe's servings minus the household's usual portions. For example, a recipe for 6 in a household of 2 suggests 4 portions. Without an answer, nothing is added.
- **Fridge** is chosen by default. **Freezer** is offered when the dish freezes well. The app decides that from the category: soups, stews, sauces, chili and lasagna do; salads and fried food don't.
- One tap saves a leftovers item (section 0) and says: "Added to the fridge: Leftovers: Beef chili, 2 portions, until Tuesday." **Undo** stays on screen for a few seconds.
- When the week plan has a lunch marked "Leftovers from the day before" for the next day, the suggested number covers it, and the message says so: "Enough for tomorrow's lunch."

The same question also shows when leftovers are added by hand. In the Inventory, **Add item** gets a **Leftovers** shortcut: name, portions, place. No AI, no daily limit.

### 1b. The reminders
Leftovers keep only about 3 days, so they get their own reminders, on top of the regular morning expiry alert.

| When | Where | What it says |
| --- | --- | --- |
| Every day, while there are leftovers | **Home**, a "Leftovers to eat" card at the top | "Beef chili · 2 portions · eat by Tuesday", with **Eat it now** and **Freeze it**. Sorted by the date they go bad |
| The day before they go bad (fridge), at the alert time | Notification | "Eat the chili leftovers by tomorrow, or freeze them." Tapping opens the card |
| The day they go bad | Notification (only if still there) | "Last day for the chili leftovers." |
| Next meal suggestions | Recipes tab | One suggestion that uses the leftovers, marked "Uses your leftovers" (section 4) |

- **Eat it now** takes one portion off; the last portion removes the item and counts it as used in "This month". There is no review screen: it's one tap with Undo.
- **Freeze it** moves the item to the freezer. The date becomes about 2 months, and the reminders stop until it is taken out.
- **Thrown out:** removing a leftovers item asks **Eaten** or **Thrown out**, like any item today, so "This month" stays honest.
- **Settings** (More → Expiry alerts): a switch **Leftovers reminders**, on by default when alerts are on. They use the same time and the same phone as the expiry alerts. There is no separate time to set.

### How the reminders are sent
- **Installed web app:** the hourly server job that sends the morning alerts (`send-expiry-push`) also checks for leftovers due tomorrow or today. Leftovers join the alert that is already being sent, so there is never a second notification at the same time: "Beef chili leftovers: last day tomorrow · 2 other items expire soon".
- **Android app:** it plans the same reminders on the phone, like its expiry alerts.
- No new service and no cost: the same Web Push and the same job.

### Edge cases
- **Two households:** each alert says which household, as today.
- **Leftovers eaten on another phone:** the item is gone, so no reminder is sent. The server checks at sending time.
- **Date changed by hand:** the reminders follow the new date.
- **A recipe made twice:** two leftovers items, each with its own date. They are not merged, because their dates differ.

---

## 2. What you ate reminder

**Goal:** keep the inventory right without thinking about it. Today, the inventory is only right if someone taps **I made it**. This reminder asks once a day, at supper time, and takes 10 seconds to answer.

### The reminder
- **When:** once a day at a time the person picks (default 19:30), only on days the person turns on (default: every day).
- **Who:** one person per household is enough. The setting is per person, and the setting shows which other members of the household are also asked, so nobody answers twice.
- **Notification:** "What was for supper tonight?" If something was planned: "Was it the beef tacos tonight?"
- **When someone already answered today** (I made it, Restaurant, Leftovers, from any phone of the household), nobody is reminded. The server checks at sending time.

### The screen it opens: "What did you eat?"
A short screen with big buttons, one meal at a time. Supper by default; lunch and breakfast are optional (setting).

| Button | What happens |
| --- | --- |
| **The planned meal** ("Beef tacos", when the week plan has one) | Opens its **I made it** review, as today, then **Any leftovers?** (section 1) |
| **Something we saved** | A search over the saved recipes and meals, then **I made it** |
| **Something else** | Type it ("spaghetti with meat sauce"). The AI turns it into an **I made it** review, like a typed change today ("we used 500 g of ground beef and a jar of sauce"). It counts as one of the day's typed changes |
| **Leftovers** | Lists the leftovers in the inventory; tap the ones eaten (one portion off each) |
| **Restaurant or takeout** | Opens section 3 |
| **Didn't eat at home / skip** | Nothing changes. The day counts as answered |

- Every path ends on the usual review: nothing changes in the inventory before **Confirm**.
- **The planned meal didn't happen:** when supper was something else, the screen offers to move the planned recipe to another day of the week ("Move Beef tacos to Thursday?"). Its freezer reminder moves with it.
- Afterwards, the saved recipe's **Last made** is set, as with **I made it** today.

### Also on Home
Until the evening's question is answered, Home shows a small line after the reminder time: "What was for supper? Answer". It disappears once answered, or at midnight.

### Settings (More → Food and recipes → **What you ate**)
- Remind me: on/off. Time. Days of the week. Meals to ask about (supper; lunch; breakfast).
- Off by default, because it's a new notification. The first **I made it** after this ships offers to turn it on, once.

### How it is sent
Same as section 1: the hourly job checks who asked for a reminder at this hour, and the Android app plans it on the phone. Answering is recorded as a "meal log" line (see below), so every phone knows the day is answered.

**Database change:** a small `meal_log` table, one row per household, day and meal:
- what it was: planned recipe, saved recipe, typed, leftovers, restaurant or skipped;
- the saved recipe, if any;
- who answered.

It is kept 60 days, then deleted by the daily clean-up. Members of the household can read and write it; nobody else can. It never holds what was typed: only the kind and the saved recipe.

Later, this log can feed "This month" on Home ("12 suppers at home, 2 restaurants, 5 leftovers meals") and help the AI avoid suggesting what was eaten two days ago. That later part is not in this plan.

---

## 3. Restaurant mode, with leftovers

**Goal:** a meal out, or takeout, doesn't break the plan or the inventory, and the doggy bag doesn't get forgotten in the fridge.

### Before: planning a meal out
- In the **week plan**, any meal can be set to **Restaurant / takeout** instead of a recipe, with an optional name ("Pizza Thursday", "Sushi place").
- That meal shows a fork-and-knife line, and:
  - the AI week planner leaves it alone and doesn't plan leftovers from it;
  - **Home** says "Tonight: restaurant", and doesn't suggest a supper;
  - the **Recipes** tab doesn't suggest that meal for that day;
  - no thaw reminder is made for it.
- **Database:** the `meal_plan` line can have no recipe and a `restaurant` flag, with an optional name (at most 60 characters).

### After: back home
From the evening reminder (section 2 → **Restaurant or takeout**), or from the planned restaurant line on Home (**We're back**):

> **Did you bring leftovers home?** [ No ] [ Yes ]
>
> Yes → What is it? ("Pad thai") · How many portions? [ 1 ] [ 2 ] [ 3+ ] · Fridge / Freezer

- This saves a leftovers item (section 0) with `leftover_source = restaurant`. The name is what was typed: "Leftovers: Pad thai" / « Restes : Pad thaï ».
- **Keeping time:** 3 days in the fridge, like home leftovers, counted from the meal. Food-safety advice for restaurant food is the same as for home leftovers (in the fridge within 2 hours, eaten within 3 to 4 days); the app keeps the shorter, safer 3 days.
- The leftovers reminders of section 1 apply: Home card, the day before, the last day.
- **No AI and no daily limit.** The name is used as typed. No prices, no restaurant address, no bill amount, nothing about the outing is stored beyond the optional name in the plan.
- **Nothing is taken out of the inventory**, since nothing was cooked.

### Restaurant without a plan
The evening reminder covers this: **Restaurant or takeout** works the same with nothing planned. If a recipe was planned that night, it offers to move it to another day (section 2).

---

## 4. Leftovers for lunch, no cooking

**Goal:** lunch on workdays is quick: eat yesterday's leftovers, or put something together with no cooking. Never a recipe that needs the stove at noon.

### 4a. In the week plan
The AI planner already has **Cook extra at supper for the next workday's lunch**. This feature makes those lunches real and safe:
- **The lunch line uses the leftovers item.** When the supper is marked made and **Any leftovers?** is answered (section 1), the next day's lunch line points to that leftovers item: "Lunch: Beef chili leftovers (2 portions in the fridge)."
- **If no leftovers were saved** (supper skipped, or everything eaten), the lunch line says "No leftovers from last night" and offers:
  - **Use other leftovers:** any leftovers item in the fridge;
  - **No-cooking lunch idea:** 3 AI suggestions with no cooking (below);
  - **Remove this lunch.**
- **New choice in "Plan with the AI": Lunches: leftovers or no cooking.** With it, the planner never puts a recipe that needs cooking on a workday lunch. Each lunch is either the day before's supper leftovers or a no-cook meal. Weekend lunches follow the regular choices.
- **Leftovers already in the fridge count:** the planner uses the leftovers in the inventory first, starting with the ones that expire soonest, before planning new extra portions.

### 4b. "No cooking" in Recipes
- A new filter next to time and difficulty: **No cooking**, a switch remembered with the other filters.
- **No cooking** means no stove, oven, barbecue or air fryer. Reheating in the microwave or the toaster is allowed, and so are sandwiches, wraps, salads, bowls, cold plates, overnight oats and yogurt bowls.
- The suggestions come in two kinds, in this order:
  1. **Leftovers to reheat**, from the leftovers items: shown as cards without AI (the leftovers item, its portions, "reheat 2 to 3 minutes"), and free of the daily limit.
  2. **No-cook ideas** from the AI with what is in the inventory, which count as recipe requests as today.
- **New ready-made prompt:** "Lunch with no cooking" / « Dîner sans cuisson ». (The existing one is "A meal with the leftovers".)
- On a weekday before 14:00, the Recipes tab opens on lunch already. With **Lunches: leftovers or no cooking** chosen, it opens with **No cooking** on.

### AI changes
- **Prompt:** a no-cook rule. When "no cooking" is asked, no step may use heat other than a microwave or toaster, and the total time is at most 10 minutes. The leftovers are named as leftovers and used first.
- **Checked in code, not trusted:** a recipe whose steps mention bake, fry, boil, roast, simmer, grill or sauté (in English or French) is dropped from a "no cooking" answer. The cases for this check are tested.
- The recipe prompt version goes up (r5 → r6), and new AI eval cases are added: a no-cook lunch in English and in French, a lunch from leftovers, and the case with no leftovers. The eval can run from January 1 (the private repo's Actions minutes); until then the change is only tested with the fake AI.

---

## How the four fit together: one evening and the next day

1. **Monday, 18:30:** you cook the planned chili (6 servings). **I made it** → the ingredients come out → **Any leftovers? 4 portions, fridge.** They keep until Thursday.
2. **Monday, 19:30:** the "what did you eat" reminder doesn't come: the chili already answered it.
3. **Tuesday, 11:45:** Home shows "Lunch: Beef chili leftovers (4 portions, eat by Thursday)." **Eat it now** → 3 left.
4. **Wednesday morning alert:** "Beef chili leftovers: last day tomorrow. Freeze them?" → **Freeze it**: they keep 2 months.
5. **Wednesday evening:** the plan says **Restaurant**, and Home says "Tonight: restaurant". Back home, **We're back** → **Leftovers: Pad thai, 1 portion.**
6. **Thursday lunch:** **No cooking** suggests the pad thai to reheat first, then a wrap with what is in the fridge.

---

## What it takes

| Part | Work |
| --- | --- |
| Database | One migration: 2 columns on `inventory_items`; restaurant meals on `meal_plan` (recipe optional, `restaurant`, a name); the `meal_log` table with its security rules, a 60-day clean-up, and the "answered today" check; new alert settings on `profiles` (leftovers switch, what-you-ate time, days, meals). Database tests: a member can, an outsider can't, a "Recipes and list" member can log a meal but not change the inventory |
| Server | `send-expiry-push` adds leftovers to the morning alert and sends the "what did you eat" reminder at its time; the recipe prompt adds no-cook and leftovers-first, with the code check |
| App | The **Any leftovers?** step; the Leftovers shortcut in Add item; the **Leftovers to eat** card on Home; the **What did you eat?** screen; restaurant lines in the week plan; the **No cooking** filter and prompt; settings; English and French text |
| Android app | The new reminders planned on the phone (no new APK needed if it reads them like the expiry alerts; otherwise one new APK) |
| Tests | App tests for each screen and edge case, function tests for the alerts and the no-cook check, the accessibility check of the new screens in both languages, AI eval cases |
| Cost | $0. The same services: no new AI per reminder, and only "Something else" and the no-cook ideas use AI requests |

**Suggested build order:** each step is usable on its own.
1. The base and **1. Leftovers reminder**. The most useful, and everything else builds on it.
2. **3. Restaurant mode.** Small, it reuses the base.
3. **4. Leftovers for lunch, no cooking.** It needs a prompt change, so the AI eval should run after January 1.
4. **2. What you ate reminder.** The biggest, and the one that most needs a try on the phone.

---

## Open questions for the owner

Each has a suggested answer; one word ("as suggested") is enough to go.

1. **Leftovers keeping time:** 3 days in the fridge (the app's current table), or 4 days (the upper end of Health Canada's advice)? *Suggested: 3.*
2. **Two notifications or one:** leftovers inside the morning expiry alert (one notification), or a separate leftovers notification at supper time, when deciding what to eat? *Suggested: inside the morning alert.*
3. **What you ate reminder:** off by default and offered once, or on for everyone with alerts? *Suggested: off, offered once.*
4. **Which meals does the reminder ask about:** supper only, or also lunch? *Suggested: supper only, lunch as an option.*
5. **Restaurant leftovers:** ask for a name, or just "Restaurant leftovers" with an optional name? *Suggested: optional name.*
6. **No cooking and the microwave:** is reheating in the microwave "no cooking"? *Suggested: yes.*
7. **Build now or after the January eval:** parts 1 and 3 need no AI change and can be built now; part 4 changes the AI instructions. *Suggested: build 1 and 3 now, 4 and 2 next.*
