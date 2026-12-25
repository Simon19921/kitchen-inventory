#!/usr/bin/env bash
# Every hour: asks for a new review of each open pull request that got no answer. Needs REPO and GH_TOKEN.
# After 8 tries on one commit (an expired token, a long limit, a run that dies), about once a day only.
set -euo pipefail
now=$(date +%s)

again() { # <number> <commit>
  local marks state since tries run
  # Newest first.
  marks=$(gh api "repos/$REPO/commits/$2/statuses?per_page=100" | jq '[.[] | select(.context == "Claude approval")]') || return 1
  state=$(jq -r '.[0].state // "none"' <<< "$marks")
  since=$(jq -r --argjson now "$now" 'if .[0] then ($now - (.[0].created_at | fromdate)) / 60 | floor else 0 end' <<< "$marks")
  # Each try marks the commit "pending" once, when it starts, however it ends.
  tries=$(jq '[.[] | select(.state == "pending")] | length' <<< "$marks")
  case $state in
    success | failure) return 0 ;;
    # Still being read? Fifteen reviewers can take over an hour, and asking again would stop them: look at the run itself.
    pending)
      [ "$since" -ge 10 ] || return 0
      run=$(jq -r '.[0].target_url // "" | capture("/actions/runs/(?<id>[0-9]+)").id // ""' <<< "$marks")
      [ -z "$run" ] || [ "$(gh api "repos/$REPO/actions/runs/$run" --jq .status)" = completed ] || return 0
      ;;
  esac
  if [ "$tries" -ge 8 ] && [ "$since" -lt 1380 ]; then
    echo "#$1: $tries tries, now once a day"
    return 0
  fi
  echo "#$1: asked again (was: $state)"
  gh api -X POST "repos/$REPO/actions/workflows/claude-review.yml/dispatches" -f ref=main -f "inputs[pr]=$1"
}

open=$(gh api "repos/$REPO/pulls?state=open&base=main&per_page=100" |
  jq -r --arg repo "$REPO" '.[] | select((.draft | not) and .head.repo.full_name == $repo) | "\(.number) \(.head.sha)"')
failed=0
while read -r number head; do
  [ -n "$number" ] || continue
  # One that fails doesn't stop the others.
  again "$number" "$head" || { echo "::warning::#$number could not be asked"; failed=1; }
done <<< "$open"
exit "$failed"
