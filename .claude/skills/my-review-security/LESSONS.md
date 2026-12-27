# Lessons: security and privacy

Read before every review of this subject, by the rules at the top of `my-review-pr/LESSONS.md`.

- **#36:** When a check reuses an earlier answer, look at what that answer really covered (files left unread, an approval only carried over, a file left out of
  the list): the script that reuses it sees only a yes or a no.
- **#36:** When a script says that a file "didn't change" between two commits of a branch, also check what `main` changed in it meanwhile: a merge that keeps the
  branch's version undoes main's fix while the file itself stays the same.
