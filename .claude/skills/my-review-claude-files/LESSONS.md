# Lessons: instructions for claude

Read before every review of this subject, by the rules at the top of `my-review-pr/LESSONS.md`.

- **#21:** Follow the instructions also when the work is cut short. "Push what is unfinished" would have shown an unfixed security fault in a public repo.
- **#21:** Compare who decides with `docs/DECISIONS.md`. A step can skip something the owner asked to see first without saying so.
- **#22:** When a change adds a step that writes things down (backlog, review, lesson, description), follow it with a live security fault: the repo and the
  reviews are public, and a rule that protects it in one skill doesn't cover the others.
- **#24:** When a change adds an exception to one step of a skill, search the whole file for other lines that ask for the same act (push, note, write down):
  a general habit under another heading can still contradict it.
- **#26:** When a change moves an act earlier ("push as soon as"), list the checks that used to come before it, and see whether its
  exception can be judged at that moment: "unfinished" can't be, before anyone has read the work.
- **#27:** When a list of checks is replaced by a finer one, map each old line to the new ones: a longer list can still look less at something.
- **#27:** When one brief goes to several agents, compare each order in it with every agent's `tools:` line: one that only reads can't keep notes.
- **#29:** When a change narrows what an agent or a skill does, search every skill for its name: a step that relied on its old, wider role still starts it, and nothing fails to show it.
- **#29:** When a script chooses who looks, follow one file through each way of being chosen up to what the reviewer is handed: being called and being given the file can follow two rules.
- **#27:** When one agent is forbidden something ("never call a real model"), look for every other agent sent to the same skill or tool: its commands may spend the free quota the app lives on.
- **#29:** When a script remembers an answer from one commit to the next, follow a second push: a file chosen by a word can change on a line without it, and a request for changes can disappear with the line that called its reviewer.
- **#29:** When a branch moves lines out of a file that `.gitattributes` merges with `union`, read that file again after each merge of `main`: the moved lines come back without a conflict, and nothing fails to show it.
- **#33:** When a change gives every session something that only one skill had (an hourly task, a wake-up, a name), search the skills' descriptions for "when the … fires": every session sees them, and one can start a mode the owner turned off.
- **#33:** When rules move out of a file, list everyone who reads that file (the session, helpers, the reviewer without web access) and check that each still reaches the new place, also when the download fails.
- **#36:** When a script decides by a date whether an earlier answer still counts, check that it uses the moment the rule reached `main` (the merge), not the moment its commit
  was written: other pull requests are reviewed with the old rule in between.
- **#34:** When rules or scripts move from the protected `main` to a place without required reviews, list what that protection stopped without saying so (a repair, a
  loosening, a push), and check that a written rule the acting session reads now stops it.
- **#34:** When a long text is replaced by a short local one that wins over a shared one, look at each sentence kept for the exception that stood beside it in the old text:
  the short copy can cancel an exception that the shared text still has.
- **#38:** When a helper moves out of the repo to a plugin, list every skill that calls it and also what only the owner starts: the way to work without the plugin, and the facts about this app, must reach
  each of them, not only the biggest caller.
