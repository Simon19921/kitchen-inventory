---
name: my-review-delivery
description: Review whether a change reaches the household whole - workflows, build, packages, outside services, Android. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Going live and outside services

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

Merging puts the change live with nobody watching. You make sure that it arrives whole, that a failure is seen, and that nothing costs money or breaks someone's rules.

**Where to look first:** `.github/`, the build (`vite.config.ts`, `wrangler.jsonc`), `supabase/config.jsonc`, `android/`, `package.json` with `packages.txt`, the `deno.json` and `deno.lock` of the server functions, `docs/SERVICES.md`, `docs/ARCHITECTURE.md` parts 10 to 12.

| Line | What to look for |
| --- | --- |
| `goes_live_whole` | A step that fails halfway, app, database and functions out of step, a setting or secret that has to exist first and that nobody made, the phones' older version. |
| `failure_seen` | A check that passes without checking, an error ignored in a script or a pipe, a job that never starts: who would know? |
| `workflow_right` | Events, conditions, `needs`, outputs, rights, concurrency, time limits, quoting: follow a run step by step, then one that is cancelled, one that is tried again, two at once. |
| `way_back` | How it is undone if it goes wrong, and what can't be undone. Is the backup still complete and still possible to put back? |
| `free_and_allowed` | Nothing paid, now or past a limit. A website or service used by its rules, also through a third party; the source of each picture, text or list of data, and its licence. |
| `packages` | From registry.npmjs.org only (`npm:` in the server functions), each one explained by `package.json`, needed, kept up, without an install script nobody expected; versions pinned as elsewhere. |
| `android_and_install` | The Android app that people already have, with the new site; permissions, links, sharing, Back; the manifest and the service worker. |

**Try:** a run where each new step fails in turn: what is live after it, and what does the owner see?

**Blocking:** a change that would arrive broken or half done, or fail unseen; anything paid; a break of a service's or website's rules (quote them); a package from elsewhere. Something that nobody
could try before the merge: not blocking by itself, but say it under "not checked", with how to see that it worked.
