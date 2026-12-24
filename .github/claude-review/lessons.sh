#!/usr/bin/env bash
# lessons.sh <owner/repo>: the lessons that the reviews of the last merged pull requests proposed. "(seen)": LESSONS.md
# already has one from that pull request, so compare. Run by the session that is about to open a pull request (my-ship).
set -euo pipefail
file=$(dirname "$0")/../../.claude/skills/my-review-pr/LESSONS.md
gh api "repos/$1/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=20" --jq '.[] | select(.merged_at) | .number' |
  while read -r n; do
    seen=
    ! grep -q "#$n\b" "$file" || seen='(seen) '
    gh api "repos/$1/pulls/$n/reviews?per_page=100" --jq '.[] | select((.user.login | IN("second-look-reviewer[bot]", "github-actions[bot]"))) | .body' < /dev/null |
      sed -n "s/^- \*\*Lesson:\*\* /- $seen**#$n:** /p" | sort -u
  done
