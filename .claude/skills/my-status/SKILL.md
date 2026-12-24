---
name: my-status
description: Say where this app stands - what is live, what is built but not live, what is in progress, what waits for the owner, and what there is to test on the phone. Use when the owner asks "what isn't live yet?", "are these done?", "what have you done?", "what are you waiting for?", "what do I need to test?" or for a list of remaining tasks.
---

# Where things stand

Look, don't remember: an answer from memory has been wrong before.

```bash
git fetch -q origin; git status --short; git log --oneline -12 origin/main
git branch -r --no-merged origin/main --sort=-committerdate | head       # built, not merged
gh run list --limit 8 --json workflowName,headBranch,status,conclusion -q '.[]|[.workflowName,.headBranch,.status,.conclusion]|@tsv'
```

- **Live** means merged, deployed and seen in the live app: `my-ship/check-live.mjs` with a text of the
  feature. Otherwise it is "merged, going live".
- **The owner's requests:** go through their messages since the last status, one by one, with every
  part of a message that had several. Each one is live, built, in progress, not started or refused.
- **Waiting for the owner:** open questions, `docs/PHONE-TESTS.md` boxes not ticked, account steps.

## The answer

Short, in this order, leaving out what is empty:
1. One line that answers the question asked.
2. **Live since last time**, **Built, not live yet** (and why), **Being worked on**, **Not started**.
3. **Waiting for you:** each with its steps, a direct link and how long it takes.

Plain words: say what it does for them, never a bare code, branch or file name ("the week plan",
not "R9"). For "what do I need to test?", give only the boxes not ticked, with their steps, in the
order they'd do them. Never tick a box they have not reported.
