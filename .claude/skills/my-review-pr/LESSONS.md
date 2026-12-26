# What earlier reviews taught

The reviewer reads this before every review, as it is on `main`. One lesson a line: where it comes from, what to do next time, why.
A lesson says where to look further. It never makes a review lighter, never says that something is fine without looking, and never names
a person or a secret. 40 lines at most: join two that say the same, drop one that a test now guards.

- **#17, #20:** When a change makes a rule read a name differently, look for everything else that asked the old reading (leftovers asked
  "which food is this?" and got ground meat). A food date became 4 days too late.
- **#20:** A fix tried on one example: try the same case with its neighbours (chicken, turkey and duck, not only pork; "with" and "and"; French and English).
- **#20:** "No worse than before" compares with one moment. The same fault may be older: check the result itself, not only the difference.
- **#21:** Instructions for Claude: follow them also when the work is cut short. "Push what is unfinished" would have shown an unfixed security fault in a public repo.
- **#21:** Instructions for Claude: compare who decides with `docs/DECISIONS.md`. A step can skip something the owner asked to see first without saying so.
- **#9:** A new workflow, event or outside setting can be right on paper and refused by the service. If nothing shows that it ran for real, say so under "not checked".
- **#22:** When a change adds a step that writes things down (backlog, review, lesson, description), follow it with a live security fault: the repo and the
  reviews are public, and a rule that protects it in one skill doesn't cover the others.
- **#22:** A limit on retries that counts only one way of failing doesn't stop the others: count the tries.
- **#25:** In a workflow, `continue-on-error` covers a step once it runs, not the fetching of its action when the job starts: when a new step "can't block
  anything", follow what happens if its action can't be fetched.
- **#24:** When a change adds an exception to one step of a skill, search the whole file for other lines that ask for the same act (push, note, write down):
  a general habit under another heading can still contradict it.
- **#28:** An existing form or action opened from a new place: go through its existing tests (removed on the other phone, lost answer,
  changed meanwhile) from that place. What the old page around it said or did may be missing.
- **#28:** A new full-screen layer: list what it covers that must stay in reach (running timers, page messages), and try closing it while
  another layer is open inside it.
- **#26:** Instructions for Claude: when a change moves an act earlier ("push as soon as"), list the checks that used to come before it, and see whether its
  exception can be judged at that moment: "unfinished" can't be, before anyone has read the work.
- **#27:** Instructions for Claude: when a list of checks is replaced by a finer one, map each old line to the new ones: a longer list can still look less at something.
- **#27:** Instructions for Claude: when one brief goes to several agents, compare each order in it with every agent's `tools:` line: one that only reads can't keep notes.
- **#28:** A form that can change mode while open (editing becomes saving as new when the record disappeared): check each starting value in the
  new mode. A default that was never sent before may now be saved.
- **#28:** Typed text that must survive a removal on the other phone: list everything the screen depends on (the record, and the plan line or list
  row that shows it), not only the record.
- **#27:** Instructions for Claude: when one agent is forbidden something with a tool or skill (calling a real model), check every other agent sent to the same one.
- **#28:** A fix that keeps something on screen after it left one list: remove in turn each other record it is drawn from (the recipe, not only
  the plan line), by the other phone and by the nightly clean-ups.
- **#32:** When a change says a browser check covers a new screen, follow what the check's stand-ins answer for the data that screen reads: removals
  were only pretended, so a list of removed food was measured empty.
- **#27:** Instructions for Claude: when one agent is forbidden something with a tool or skill (calling a real model), check every other agent sent to the same one.
- **#35:** When a script decides which tests may be skipped, compare the folders it allows to skip with the folders its search can return: one that is only in
  the first list is skipped without a word.
