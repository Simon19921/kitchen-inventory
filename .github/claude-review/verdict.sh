#!/usr/bin/env bash
# Turns the reviewer's answer (ANSWER, JSON, empty if there was none) into a review on the pull request
# and the "Claude approval" status. Needs REPO, NUMBER, HEAD, RUN_URL and GH_TOKEN.
# APP_TOKEN: posts the review as the GitHub app "Second Look Reviewer". Without it, or if it is refused: as github-actions.
set -euo pipefail

status() {
  gh api "repos/$REPO/statuses/$HEAD" -f state="$1" -f context="Claude approval" \
    -f description="$2" -f target_url="$RUN_URL" > /dev/null
}
review() {
  local json
  json=$(jq -n --arg event "$1" --arg body "$2" --arg commit_id "$HEAD" '$ARGS.named')
  if [ -n "${APP_TOKEN:-}" ]; then
    GH_TOKEN=$APP_TOKEN gh api "repos/$REPO/pulls/$NUMBER/reviews" --input - <<< "$json" > /dev/null && return
    echo "::warning::Second Look Reviewer could not post ($1): trying as github-actions"
  fi
  gh api "repos/$REPO/pulls/$NUMBER/reviews" --input - <<< "$json" > /dev/null
}

if ! jq -e '(.verdict | IN("approve", "request_changes")) and (.findings | type == "array")' \
  <<< "${ANSWER:-null}" > /dev/null 2>&1; then
  status error "No answer from Claude: tried again every hour"
  # Said once for each commit, however many times it is tried.
  said=$(gh api "repos/$REPO/pulls/$NUMBER/reviews?per_page=100" |
    jq --arg head "$HEAD" 'any(.[]; .commit_id == $head and (.body | startswith("**No review yet:**")))')
  [ "$said" = true ] ||
    review COMMENT "**No review yet:** Claude gave no answer (usage limit, expired token, or a fault). [What happened]($RUN_URL). Not approved. It is tried again every hour by itself; an expired token needs the owner."
  echo "::error::No answer from Claude"
  exit 1
fi

body=$(jq -r '
  def line: gsub("\\s*\n\\s*"; " ");
  def list: map("- `\(.file):\(.line)` \(.problem | line)\n  - **How I know:** \(.evidence | line)\n  - **Cause:** \(.cause | line)\n  - **Fix:** \(.fix | line)") | join("\n");
  (.findings | map(select(.blocking))) as $must | (.findings | map(select(.blocking | not))) as $may |
  .summary
  + (if $must | length > 0 then "\n\n### To fix before merging\n" + ($must | list) else "" end)
  + (if $may | length > 0 then "\n\n### Not blocking\n" + ($may | list) else "" end)
  + (if .lessons // [] | length > 0 then "\n\n### For the next reviews\n" + (.lessons | map("- **Lesson:** \(line)") | join("\n")) else "" end)
  + "\n\n<details><summary>What was checked</summary>\n\n"
  + (.checklist // {} | to_entries | map("- **\(.key | gsub("_"; " "))**: \(.value | line)") | join("\n"))
  + "\n\n**Tried to break it:**\n" + (.tried // [] | map("- \(.case | line) → \(.outcome | line)") | join("\n"))
  + "\n\n**Files of the change read:** \(.files // [] | map(select(.read != "not read")) | length) of \(.files // [] | length). **Also read:** \(.context // [] | join(", "))"
  + "\n\n**Not checked:** \(.not_checked // "not said" | line)\n</details>"' <<< "$ANSWER")
body=${body:0:60000} # GitHub refuses more than 65,536 characters

# Both must agree: a blocking finding never goes with an approval.
if jq -e '.verdict == "approve" and all(.findings[]; .blocking == false)' <<< "$ANSWER" > /dev/null; then
  # The status first: the review wakes the session that waits for it.
  status success "Approved"
  # GitHub refuses an approval from a workflow unless the owner's setting allows it. The status is what counts.
  review APPROVE "**Approved by Claude**

$body" 2> /dev/null || review COMMENT "**Approved by Claude**

$body"
  # An earlier "changes requested" would stay on the page next to the approval.
  gh api "repos/$REPO/pulls/$NUMBER/reviews?per_page=100" \
    --jq '.[] | select((.user.login | IN("second-look-reviewer[bot]", "github-actions[bot]")) and .state == "CHANGES_REQUESTED") | .id' |
    while read -r id; do
      gh api -X PUT "repos/$REPO/pulls/$NUMBER/reviews/$id/dismissals" -f message="Approved since" > /dev/null || true
    done || true
else
  # The review first: if it can't be posted, the status stays "being read" and the review is asked for again.
  review REQUEST_CHANGES "**Changes requested by Claude**

$body"
  status failure "Changes requested: see the review"
fi
