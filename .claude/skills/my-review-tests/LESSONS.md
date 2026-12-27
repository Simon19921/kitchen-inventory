# Lessons: tests and checks

Read before every review of this subject, by the rules at the top of `my-review-pr/LESSONS.md`.

- **#32:** When a change says a browser check covers a new screen, follow what the check's stand-ins answer for the data that screen reads: removals
  were only pretended, so a list of removed food was measured empty.
- **#35:** When a script decides which tests may be skipped, compare the folders it allows to skip with the folders its search can return: one that is only in
  the first list is skipped without a word.
- **#36:** When a new allowed value is added to a list that a script checks as "anything except X", follow what the script now lets through and look for a test
  that uses it: the check gets weaker without one of its lines changing.
- **#36:** When a test makes its own git history for a script that reads dates or commits, check that it is made the way `main` really gets changes (a merge with older
  branch commits): a commit put straight on `main` can pass where the real case fails.
- **#34:** When a test moves to another repo with the code it guards, look at which version the project follows (a branch or a fixed commit) and whether the test runs before
  that version goes live: the same test can protect less from its new place.
- **#36:** When a change widens a guard, read again the tests beside it: a case whose data now meets the wider guard passes for that reason, and no longer shows what its name says.
- **#38:** When a change adds a test or check script, compare its path with the files of the tests reviewer in `.github/claude-review.json`: a test outside them can be loosened later without this subject being called.
