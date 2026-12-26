#!/usr/bin/env bash
# Every hour: asks for a new review of each open pull request that got no answer. Needs REPO and GH_TOKEN.
# After 8 tries on one commit (an expired token, a long limit, a run that dies), about once a day only.
# One at a time, oldest first (owner request 2026-12-26: reviews use less of the plan): the next one is asked once the one before has
# its answer, and none after a review that got no answer, because after a usage limit they would all stop halfway and lose what they used.
set -euo pipefail

# The newest "Claude approval" marks of a commit, newest first.
marks() { gh api "repos/$REPO/commits/$1/statuses?per_page=100" | jq '[.[] | select(.context == "Claude approval")]'; }

waiting() { # <number> <commit>: is it waiting for an answer?
  local now marks state since tries run
  now=$(date +%s)
  marks=$(marks "$2") || return 2
  state=$(jq -r '.[0].state // "none"' <<< "$marks")
  since=$(jq -r --argjson now "$now" 'if .[0] then ($now - (.[0].created_at | fromdate)) / 60 | floor else 0 end' <<< "$marks")
  # Each try marks the commit "pending" once, when it starts, however it ends.
  tries=$(jq '[.[] | select(.state == "pending")] | length' <<< "$marks")
  case $state in
    success | failure) return 1 ;;
    # Still being read? Fifteen reviewers can take over an hour, and asking again would stop them: look at the run itself.
    pending)
      [ "$since" -ge 10 ] || return 1
      run=$(jq -r '.[0].target_url // "" | capture("/actions/runs/(?<id>[0-9]+)").id // ""' <<< "$marks")
      [ -z "$run" ] || [ "$(gh api "repos/$REPO/actions/runs/$run" --jq .status)" = completed ] || return 1
      ;;
  esac
  if [ "$tries" -ge 8 ] && [ "$since" -lt 1380 ]; then
    echo "#$1: $tries tries, now once a day"
    return 1
  fi
}

answered() { # <commit> <time asked>: waits for the answer of the review just asked. Fails without one.
  local deadline newest
  deadline=$(($2 + ${AGAIN_WAIT:-3000}))
  while :; do
    # A minute of margin: GitHub's clock and this one can differ a little.
    newest=$(marks "$1" | jq -r --argjson asked "$(($2 - 60))" '.[0] | select(. and (.created_at | fromdate) >= $asked) | .state') || newest=''
    case $newest in
      success | failure) return 0 ;;
      error) return 1 ;;
    esac
    [ "$(date +%s)" -lt "$deadline" ] || return 1
    sleep "${AGAIN_POLL:-30}"
  done
}

open=$(gh api "repos/$REPO/pulls?state=open&base=main&per_page=100" |
  jq -r --arg repo "$REPO" 'sort_by(.number) | .[] | select((.draft | not) and .head.repo.full_name == $repo) | "\(.number) \(.head.sha)"')
failed=0
while read -r number head; do
  [ -n "$number" ] || continue
  # One that can't be read doesn't stop the others.
  waiting "$number" "$head" || { [ $? = 1 ] || { echo "::warning::#$number could not be read"; failed=1; }; continue; }
  echo "#$number: asked again"
  asked=$(date +%s)
  gh api -X POST "repos/$REPO/actions/workflows/claude-review.yml/dispatches" -f ref=main -f "inputs[pr]=$number" ||
    { echo "::warning::#$number could not be asked"; failed=1; continue; }
  answered "$head" "$asked" || { echo "#$number: no answer, the others wait for the next hour"; break; }
done <<< "$open"
exit "$failed"
