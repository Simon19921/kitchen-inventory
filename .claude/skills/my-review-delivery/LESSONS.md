# Lessons: going live and outside services

Read before every review of this subject, by the rules at the top of `my-review-pr/LESSONS.md`.

- **#9:** A new workflow, event or outside setting can be right on paper and refused by the service. If nothing shows that it ran for real, say so under
  "not checked".
- **#22:** A limit on retries that counts only one way of failing doesn't stop the others: count the tries.
- **#25:** In a workflow, `continue-on-error` covers a step once it runs, not the fetching of its action when the job starts: when a new step "can't block
  anything", follow what happens if its action can't be fetched.
- **#29:** When a workflow hands something from one job to another as an artifact, follow "Re-run all jobs" after a new push: the older artifacts stay in the run, so what is read must say which commit it is about.
