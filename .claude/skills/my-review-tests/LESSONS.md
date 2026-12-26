# Lessons: tests and checks

Read before every review of this subject, by the rules at the top of `my-review-pr/LESSONS.md`.

- **#32:** When a change says a browser check covers a new screen, follow what the check's stand-ins answer for the data that screen reads: removals
  were only pretended, so a list of removed food was measured empty.
- **#35:** When a script decides which tests may be skipped, compare the folders it allows to skip with the folders its search can return: one that is only in
  the first list is skipped without a word.
- **#36:** When a new allowed value is added to a list that a script checks as "anything except X", follow what the script now lets through and look for a test
  that uses it: the check gets weaker without one of its lines changing.
