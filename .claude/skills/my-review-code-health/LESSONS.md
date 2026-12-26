# Lessons: the code itself

Read before every review of this subject, by the rules at the top of `my-review-pr/LESSONS.md`.

- **#36:** When a script starts to wait between two steps, check every value it read before the wait (list, commit, state): pushes, merges and other runs happen
  meanwhile, so what was fresh when the steps followed each other can be old when it is used.
- **#36:** When a script works out again what was true at an earlier moment (what a reviewer was given, what a change contained), check each value it takes from today, such as
  main's tip or a merge base: a branch merged meanwhile moves the merge base of an old commit though the branch itself didn't change.
