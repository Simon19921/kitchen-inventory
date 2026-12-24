#!/usr/bin/env bash
# lessons.sh <owner/repo>: the lessons that recent reviews proposed and that LESSONS.md doesn't have yet.
# Run by the session that is about to open a pull request (my-ship) or by my-review-main.
set -euo pipefail
file=$(dirname "$0")/../../.claude/skills/my-review-pr/LESSONS.md
gh api "repos/$1/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=20" --jq '.[] | select(.merged_at) | .number' |
  while read -r n; do
    grep -q "#$n\b" "$file" && continue
    gh api "repos/$1/pulls/$n/reviews?per_page=100" --jq '.[] | select(.user.login == "github-actions[bot]") | .body' < /dev/null |
      sed -n "s/^- \*\*Lesson:\*\* /- **#$n:** /p" | sort -u
  done
