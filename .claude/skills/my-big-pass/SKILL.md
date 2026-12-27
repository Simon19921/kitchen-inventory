---
name: my-big-pass
description: One single, big, in-depth pass over the whole app, then stop - one specialized agent for each of over 30 areas (security, leaks, bugs, speed, code, AI, screens, texts, tests, documents, Claude's own files, tech stack, other apps and ideas), check what they find, send agents to fix, improve and build, put it live, report. Use when the owner types /my-big-pass, or asks for "one big pass", "a full check and fix everything" or "go through the whole app once". Only the owner starts it. For work that goes on round after round use my-keep-improving; to look without fixing, my-review-main. Takes an optional topic and an optional time to resume by itself after a usage limit ("/my-big-pass Friday 16:05").
argument-hint: "[topic] [resume time, e.g. Friday 16:05]"
---

# One big pass (owner request 2026-12-24)

- `/my-big-pass`: the whole app.
- `/my-big-pass <topic>`: just as deep, on that part only ("recipes", "the French texts").
- `/my-big-pass Friday 16:05`: starts now, and resumes by itself at that time if it was cut short. Also after a topic:
  `/my-big-pass recipes Friday 16:05`. See "Resume time".

**It runs once.** No hourly task except the one every session has (`CLAUDE.md`, "Resume by itself after a usage limit": it only continues work cut short; a resume time is one single wake-up), no second pass, and `my-keep-improving` stays on or off as it was. Waiting for a
check or an approval in the middle is still the same pass: when the session wakes, go on from the work list.

**Agents do the work:** the looking, and every fix, improvement and new part, small ones included (grouped). The main session plans,
checks, reads each diff, merges and writes the shared docs. It takes a task over only when an agent got it wrong twice.
The one exception is the larger new feature, if there is one: it gets a session of its own (step 4).

Typing the command is the owner's go-ahead for all of it, within the limits of `CLAUDE.md` and of "New ideas" and
"Never on your own" in the `my-keep-improving` skill. They apply here as written there.

## Resume time (owner request 2026-12-24)

The owner gives it when they expect to reach their usage limit during the pass: the time their limit is back.

**Read it.** A day, date or time at the **end** of what was typed is the resume time; what comes before is the topic. English or French
("vendredi 16h05", "tomorrow 9:00", "2026-12-26 16:05"), in Québec time (`America/Toronto`) unless they name another zone.
Get the current time with `TZ=America/Toronto date`, never by guessing. It means the next time that moment comes: a time alone that is past
today is tomorrow, a weekday whose time is past today is next week. A full date already past, or a day without a time: ask, and start the pass meanwhile.

**Set it first,** before anything else in the pass, since the limit can come at any moment. One scheduled task (`create_trigger`), once, into this session:
- `name`: "Resume the big pass"; `initiation`: `human_request`
- `run_once_at`: `<YYYY-MM-DD>T<HH:MM>:00[America/Toronto]`, exactly the time given. No `cron_expression`.
- `prompt`: "Resume the big pass: use the my-big-pass skill, section Resume time, When it fires. Don't start a new pass."

Keep its id in the work list. Tell the owner the day, date and time it was set for. If it can't be created, say so at once: the pass goes on, and only the session's hourly task will resume it.

**Be ready to be cut** at any moment, without warning. The computer behind the session, scratchpad included, can be gone by then; the conversation and what was pushed remain. So:
- Write the work list **in the session** too, short: after steps 1 to 3, each time an agent reports in step 2 (one line), and each time a subject
  changes state. It says what was looked at, each finding and its state, the branches (pushed or not) and pull requests, the commit the pass started from, the id of the scheduled task.
- Copy the findings worth keeping into the session, not only their count: the agents' notes files go with the computer.
- Commit and push each subject's branch as soon as an agent hands it back, when this session may push it (step 5).
- **Except a security or privacy fix:** it is not pushed until you have read and checked it and the `risk-reviewer` has passed it (step 4); then it goes
  straight to its pull request (step 5). Until then it stays in the session: write in the work list there what was found and that its fix is not pushed.

**When it fires:**
- The pass is still at work: just continue. Finished, or stopped by the owner: do nothing but remove what remains of "Resume the big pass" and "Resume if stopped"
  (never "Resume app work every hour", which is `my-keep-improving`'s).
- It was cut: go on from the last work list, never from the beginning. First compare it with what is real (`git fetch`, the open pull requests, what
  is merged and live). Make the missing folders again from the pushed branches, and continue the agents that had not reported (step 2),
  and start again the work that was handed back but not pushed, if its folder is gone.
  What was looked at is not looked at again. Tell the owner in two lines where it goes on from.

**Change it:** the command with a time while a pass of this session is unfinished doesn't start a second pass. It moves the resume time (`update_trigger`,
or a new task if the first has fired) and the pass goes on. It fires only once: after it, the session's hourly task covers another limit.

**Remove it** (`delete_trigger`) when the pass finishes or the owner stops it, if it has not fired.

## 1. Prepare

0. A resume time was given: set it now ("Resume time").
1. Tell the owner in two lines what starts, and that it uses a large part of their plan (over 30 looks for the whole app; it can go past a usage limit, more than once). Don't wait for an answer.
2. Read [`AREAS.md`](AREAS.md), `docs/HANDOFF.md`, `docs/BACKLOG.md`, `docs/DECISIONS.md` and [`ROUNDS.md`](../my-keep-improving/ROUNDS.md): what is
   known, refused, on hold, or done lately. Look at the open pull requests: what another session has taken is left out.
3. Note the commit of `origin/main`, and give the agents that look a folder of their own with it:
   `git worktree add --detach <scratchpad>/pass origin/main`, then `npm ci` in it.
4. Start a **work list** in the scratchpad: every part to look at, then every finding with its state (to check, dropped, to fix,
   being fixed, in a pull request, live, for the owner). Update it at each step: it is what survives a long session.

## 2. Look at everything

Every line of [`AREAS.md`](AREAS.md), each by its own specialist, in its order, up to four agents at once, the next one as soon as one
ends. Nobody changes anything yet. Several areas share the local stack: the table says which. The screens go one at a time, and an agent that measures time runs with light ones only.

- **What to give:** the line, the folder, a notes file (`<scratchpad>/notes/<number>.md`), what changed there since the last pass or review, and to read
  the common brief in `AREAS.md`. The rest is in the agent's own file: don't write it again.
- **An agent this session doesn't know** (its file came after the session started, or the plugin **my** isn't there): `general-purpose`, with the model written in
  `.claude/agents/<name>.md` (for `my:<name>`: `plugins/my/agents/<name>.md` in [claude-tools](https://github.com/Simon19921/claude-tools)), told to read that file and follow it.
- **Several may be stopped by a usage limit:** when it is back, continue the same agents (`SendMessage`), don't start them again. Gone: a new one gets the notes file.
- **For a topic:** each line that touches it, narrowed to that topic. Say which lines were left out.
- An agent that says it did not get to something: send another for that part.

## 3. Check and sort

- **Check every finding yourself** in the code or the running app. Drop what you can't prove. One cause found twice is one finding.
- **Someone's data or food safety at risk right now:** tell the owner at once and fix it first, without waiting for the rest.
- A security fault that is not fixed yet is never described in the public repo: no draft, no note, no backlog line.

| Goes to | What |
| --- | --- |
| **Fix** | Every proven fault, even small, unless the fix costs more than the fault: then the backlog, with the reason |
| **Improve** | Slow, unclear, crowded, untested, tested twice, out of date or heavy, with a consequence you can name. No change for its own sake |
| **Build** | An idea that passes the "New ideas" rules. At most one larger one, in its own session, on its branch until the owner's yes |
| **The owner** | A choice that is theirs, removing something from a screen, a change to how photos are read, a change to `CLAUDE.md` or to the shared rules, replacing a technology, adding a skill or plugin made by others, their accounts |

**Some areas have rules of their own:**
- **Tests:** one is removed or merged only when another, named, was seen failing on the same break on purpose. Fewer or faster tests never prove less.
- **Documents** (owner, 2026-12-24: remove what is useless, shorten what is long, archive what is only history): archive in `docs/archive/`, with a line in its
  `README.md`. Never lose an owner decision still in force or its reason, a refused idea, an open box for the owner, a food source or a licence. Correct every link, those in
  `.claude/`, workflows, scripts and code included.
- **Claude's files:** skills and agents are corrected directly, but a step, a limit or a choice the owner asked for changes only with their yes.
  For `CLAUDE.md` and the shared rules, show the owner the exact new text. Third-party skills are never edited in place.
- **Tech stack:** use what is new in a technology we have when it replaces our own code or brings something you can name; major versions one at a time.
  What will break later goes in `docs/HANDOFF.md`, "Tied to a date".
- **Ideas from other apps:** the way of doing only, never their texts, pictures or code.

Then plan the work in **subjects**: one subject is one pull request that can be explained in one sentence. Order: data and food safety,
rights, other faults, improvements, new parts, then tests, and documents and Claude's files last (they touch what the others change). A migration the app depends on is its own subject, first.

## 4. Fix, improve, build

- **One folder per subject,** from the newest `origin/main`: `git worktree add -b <branch> <scratchpad>/<subject> origin/main`, then
  `npm ci` in it. Up to three at once, and only subjects that share no file; the others follow.
  Only one at a time may change the database or run the browser: there is one local stack.
- **Faults** go to a `fixer`. **Improvements and new parts** go to a Sonnet helper (`general-purpose`, `model: "sonnet"`), with a full brief as
  the shared rules say: the goal, the folder, the files it may change, the rules, the tests to write, what "done" means. It doesn't commit or push either.
- **The larger new feature, if one was kept,** goes to a session of its own (owner, 2026-12-24), so that it doesn't hold up the pass. At most one a pass,
  and none while another larger feature still waits for the owner's yes. Start it once the subjects are planned, as the shared rules say ("New subject, new session", "How").
  Its prompt also says: that it is Claude's idea from a big pass and the owner has **not** approved it; what it gives and why; which files the
  pass is changing; to keep its pull request a draft and ask the owner there, in that session, before it goes live; and to start no other session.
  Tell the owner in two lines, with its link. The pass doesn't build it, watch it or wait for it.
  If the session can't be started, write the idea in `docs/BACKLOG.md` and tell the owner.
- **Shared files** (translations, types, docs) belong to one subject at a time.
- **When it comes back:** read the whole diff, see that each fix has a test that fails without it, run the checks yourself.
  Send it back with exact remarks if needed.
- **Risky work** (saving, dates, rights, database, functions, prompts) gets the `risk-reviewer`; screens get a `screen-reviewer` on the new version.

## 5. Put it live

Each subject as soon as it is ready, one merge at a time: the `my-milestone-done` checklist, then the `my-ship` skill, up to the
proof that it is live. After each merge, bring the other branches up to date with `main` and run their checks again.
If this session may push only one branch, use it for one subject after another, started again from `main` after each merge.

## 6. A last look, once

When everything is live, one `reviewer` reads all that the pass changed, together (`<first commit>..origin/main`): two fixes that are right alone
can be wrong together. Fix what it proves, the same way. Don't look for new subjects any more: those go in `docs/BACKLOG.md`.

## 7. Finish and stop

The pass is over when every line of `AREAS.md` was looked at and every finding is live, dropped, in the backlog, or with the owner.
A larger feature in its own session doesn't keep the pass open.

- The last pull request adds one line to `ROUNDS.md`: date, "Big pass", the commit looked at, what was found, "nothing" included.
  It also brings `docs/HANDOFF.md` up to date.
- Remove the scheduled tasks "Resume if stopped" and, if it has not fired, "Resume the big pass" (never "Resume app work every hour", which is `my-keep-improving`'s), the folders (`git worktree remove`), and stop the local stack only if the pass started it.
- **Tell the owner,** in plain words, worst first: what was wrong and is fixed, what is better or new, what was looked at and is
  sound, what was not looked at and why, and what only they can check. One line for each group of `AREAS.md`, "nothing" included. The larger feature, if any: what it is, the link to its
  session, and that it waits for their yes there. Last, numbered, the choices that are theirs, in one question.
- **Then stop.** What they answer is done as a normal request. Another pass only when they ask.

**Cut short** (usage limit, a stop from the owner): push what is unfinished on its branch (never an unfinished security or privacy fix, and one not yet checked counts as unfinished: the repo is public,
so tell the owner here that it remains to be done), say which subjects are live and which
are not, and go on from the work list only if the owner didn't stop it. It goes on by itself, at the resume time or at the session's hourly check, as "When it fires" says; stopped by the owner, remove those
two tasks, as in step 7. If a session was started for a larger feature, say that it goes on by
itself, with its link; when the owner stopped the pass, ask whether to stop that one too.
