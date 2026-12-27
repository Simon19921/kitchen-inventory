# The areas of a big pass (owner request 2026-12-24)

Each line is one independent look by one specialist: two lines are never given to the same run of an agent, because the owner prefers
more areas looked at deeply to fewer looked at quickly. In this order: if the pass is cut, what protects the household was looked at first.

| # | Area | Agent | What to give it, besides the common brief |
| --- | --- | --- | --- |
| **Safety** | | | |
| 1 | Rights: who can read or change what | `security-reviewer` | "Rights". May use the local stack |
| 2 | Leaks and privacy | `security-reviewer` | "Leaks" |
| 3 | Saved data: lost, doubled, written over | `saved-data-reviewer` | Every way of writing or removing the household's data |
| 4 | Food dates and food safety | `food-safety-reviewer` | Everything that sets or keeps a date, with the `my-food-data` skill; hundreds of real food names in both languages |
| **Bugs** | | | |
| 5 | Sign-in, households, settings, export | `bug-hunter` | For 5 to 10, "Starts from" in the table of the `my-review-main` skill |
| 6 | Inventory and the item form | `bug-hunter` | Dates too: area 4 is a second, independent look |
| 7 | Photos, receipts, scans, typed changes | `bug-hunter` | |
| 8 | Recipes, week plan, cooking, "I made it" | `bug-hunter` | |
| 9 | Shopping list and prices | `bug-hunter` | |
| 10 | Alerts and reminders | `bug-hunter` | |
| 11 | Weak or no signal, two phones, an old open version | `bug-hunter` | Across all screens |
| **Speed and code** | | | |
| 12 | Speed on the phone | `performance-reviewer` | May use the local stack, while nothing heavy runs beside it: it measures |
| 13 | Database and server: speed, growth, soundness | `database-reviewer` | May use the local stack |
| 14 | The code itself, and larger fixes at the cause | `code-health-reviewer` | The findings of 3 to 11, if they are in |
| 15 | The AI: prompts, answers, quota, eval | `ai-reviewer` | |
| **Screens** | | | |
| 16 | Real evenings: groceries, supper, leftovers, a new member | `screen-reviewer` | For 16 to 18: the local stack, one at a time |
| 17 | Every main screen: look, crowding, clearness | `screen-reviewer` | With the `frontend-design` skill, within Spec section 11 |
| 18 | Accessibility: large text, screen reader, keyboard, contrast, touch size | `accessibility-reviewer` | What the automatic audit can't see |
| 19 | All the texts, in English and Québec French | `text-reviewer` | |
| **Going live** | | | |
| 20 | Build, deploy, backup, watching, repair | `delivery-reviewer` | "Build and deploy" and "Backup and watching". May use the local stack, in a database of its own |
| 21 | Android app and install | `delivery-reviewer` | "Android and install" |
| 22 | The app's promises: privacy notice, licences, what stores and sources allow | `docs-reviewer` | "Right and current", for the privacy notice and help in the app, the licences of packages, pictures and food data, and `docs/PRICES.md` |
| **Tests** | | | |
| 23 | What is tested and what is not; tests that are wrong | `test-reviewer` | "Missing and wrong". For 23 and 24: may use the local stack |
| 24 | Too many, duplicated, to merge, slow | `test-reviewer` | "Too many and slow". It measures too: nothing heavy beside it |
| **Documents** | | | |
| 25 | Documents: right and up to date | `docs-reviewer` | "Right and current" |
| 26 | Documents: to shorten, archive or remove | `docs-reviewer` | "Lighter" |
| **Claude's files** | | | |
| 27 | Do the rules, skills and agents agree with each other and the project | `claude-files-reviewer` | "Rules that agree" |
| 28 | Better results, faster, fewer tokens | `claude-files-reviewer` | "Better, faster, fewer tokens" |
| 29 | Existing Claude skills and plugins worth having | `claude-files-reviewer` | "Outside" |
| **Tech stack** | | | |
| 30 | What changed in our technologies and affects the app; packages and alerts | `my:stack-reviewer` | "Changes". Its file is general, so also give it the stack in `docs/SPEC.md`, `package.json`, `supabase/`, `android/`, the workflows, and `npm outdated`, `npm audit` |
| 31 | What is new in them, and better technologies or ways | `my:stack-reviewer` | "New and better". The same, and `docs/archive/STACK-REVIEW.md`: what was compared before |
| 32 | Free limits, model names, rules of the websites we use | `my:source-reader` | Each line of `docs/SERVICES.md`. It can't write notes: it reports everything, and the main session saves it |
| **New** | | | |
| 33 | Similar apps and websites | `idea-scout` | "Similar apps and sites" |
| 34 | Other kinds of apps and websites | `idea-scout` | "Other kinds" |
| 35 | What this app is missing or could do better with what it has | `idea-scout` | "This app itself" |

An area of this app that no line covers: add a line here, in the pass's last pull request.

## Common brief

Give an agent its line, the folder, its own file for notes, what changed there since the last pass, and: "Read the common brief in
`.claude/skills/my-big-pass/AREAS.md`." It says:

- Read the code in the folder you were given; change nothing in it. Throwaway files go in a folder of your own beside your notes.
- **Write each finding in your notes file as soon as you have it,** with its proof, and what you have covered: you can be stopped at any moment. Your report is
  then short: the findings in one or two lines each, what is sound, what you did not get to.
- Known, refused, accepted or waiting for the owner is not a finding: `docs/HANDOFF.md`, `docs/BACKLOG.md`, `docs/DECISIONS.md` (search them), `.claude/skills/my-keep-improving/ROUNDS.md`.
- Look in depth in your own area. Something serious seen in another one: one line, without following it.
- Four agents share a small computer: run single test files, and commands that end within about a minute. Only agents told so use the local
  stack; nobody stops it, resets it or changes its schema.
- A fault in security or privacy stays in your notes and report: never in the repo, a commit or a web search.
