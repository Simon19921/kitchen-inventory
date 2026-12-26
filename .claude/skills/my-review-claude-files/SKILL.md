---
name: my-review-claude-files
description: Review changes to what steers Claude in this project - CLAUDE.md, skills, agents, the reviewers themselves. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Instructions for Claude

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

A sentence here is carried out to the letter by a session that knows nothing else, often while the owner sleeps. Read it as that session, not as its author.

**Where to look first:** the whole changed file, not only the lines; `RULES.md`; every other skill, agent and document that speaks of the same act (search for its words); the owner's decisions in `docs/DECISIONS.md`.

| Line | What to look for |
| --- | --- |
| `followed_to_the_letter` | What a session really does with these words, step by step: the usual case, cut short, refused halfway, started twice, with another session at work. |
| `contradictions` | Another line, in this file or elsewhere, that asks for the opposite, or for the same act without the new exception. |
| `owner_decides` | A right that the owner did not give, a question to them that disappears, an act that can't be undone without their yes. |
| `made_public` | A step that writes something down (note, backlog, lesson, description): with an unfixed security fault or a personal detail in it, this repo is public. |
| `really_exists` | Each file, command, tool, agent, setting and link that is named exists and does what is said; each agent has the tools that its orders need. |
| `size_and_model` | What every session has to read got longer without need; a stronger or weaker model than the owner chose. |
| `reviewers_stay_strict` | For a change to the reviewers (`my-review-…`, `.github/claude-review.json`, `.github/workflows/claude-review*`): does any subject, file or case get **less** attention than before? Map each old line to its new place. Read `reviewers-check.txt` (in a session, run `bash <claude-tools>/review/check.sh .`, see `my-review-pr`): a FAULT in it is blocking. |

**When the reviewers change themselves:** a lesson only adds a place to look, in its own subject, with the pull request it comes from. A line of a checklist, what is blocking, the method, the choice of reviewers, the model
or the effort change only with the owner's words quoted. Otherwise it is blocking: small steps are how a reviewer drifts.

**Try:** follow the changed text as a session would, five times: usual, cut after each step, tool refused, nothing to do, everything at once.

**Blocking:** a session that follows the text would do something wrong, unsafe or not allowed, or stay stuck; a review that gets weaker. Length and style are not blocking.
