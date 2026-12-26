# Lessons: the code itself

Read before every review of this subject, by the rules at the top of `my-review-pr/LESSONS.md`.

- **#36:** When a script starts to wait between two steps, check every value it read before the wait (list, commit, state): pushes, merges and other runs happen
  meanwhile, so what was fresh when the steps followed each other can be old when it is used.
