#!/usr/bin/env bash
# verdict.sh <folder of answers>: turns the reviewers' answers (<reviewer>.json, none for those that gave no answer) into one review on the
# pull request, a status for each reviewer ("Claude review / texts") and the one that main requires, "Claude approval".
# PLAN (plan.sh) says who had to answer. Approved only when every one of them approves: a missing answer is never a yes.
# Needs REPO, NUMBER, HEAD, RUN_URL, PLAN and GH_TOKEN.
# APP_TOKEN: posts the review as the GitHub app "Second Look Reviewer". Without it, or if it is refused: as github-actions.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
folder=$1

status() { # <context> <state> <description>
  gh api "repos/$REPO/statuses/$HEAD" -f state="$2" -f context="$1" -f description="${3:0:140}" -f target_url="$RUN_URL" > /dev/null < /dev/null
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

# The plan itself must be there: without it nobody knows who had to look.
if ! jq -e '(.run | type == "array") and (.kept | type == "array") and ((.run + .kept) | length > 0)' <<< "${PLAN:-null}" > /dev/null 2>&1; then
  status "Claude approval" error "The review could not start: tried again every hour"
  echo "::error::No plan"
  exit 1
fi

# One line for each reviewer: what it said. "changes" as soon as one finding is blocking, whatever its verdict says.
all=$(mktemp)
for key in $(jq -r '.run[]' <<< "$PLAN"); do
  answer=null
  [ ! -s "$folder/$key.json" ] || answer=$(jq -c . "$folder/$key.json" 2> /dev/null) || answer=null
  jq -nc --arg key "$key" --argjson answer "$answer" --slurpfile list "$here/reviewers.json" '
    ($list[0][] | select(.key == $key) | .title) as $title
    | (if ($answer | type) != "object" then "missing"
       elif ($answer.verdict | IN("approve", "request_changes") | not) or ($answer.findings | type != "array") then "missing"
       elif $answer.verdict == "approve" and all($answer.findings[]; .blocking == false) then "approved"
       else "changes" end) as $said
    | {key: $key, title: $title, said: $said, answer: (if $said == "missing" then null else $answer end)}'
done | jq -sc . > "$all"
[ "$(jq length "$all")" = "$(jq '.run | length' <<< "$PLAN")" ] || { echo "::error::An answer was lost"; exit 1; }
count() { jq --arg said "$1" '[.[] | select(.said == $said)] | length' "$all"; }
titles() { jq -r --arg said "$1" '[.[] | select(.said == $said) | .title] | join(", ")' "$all"; }
missing=$(count missing) changes=$(count changes) approved=$(count approved)

body=$(jq -r --argjson plan "$PLAN" --slurpfile list "$here/reviewers.json" '
  def line: tostring | gsub("\\s*\n\\s*"; " ");
  def list: map("- **\(.title)** `\(.file):\(.line)` \(.problem | line)\n  - **How I know:** \(.evidence | line)\n  - **Cause:** \(.cause | line)\n  - **Fix:** \(.fix | line)") | join("\n");
  def title: . as $key | $list[0][] | select(.key == $key) | .title;
  [.[] | select(.answer) | . as $r | .answer.findings[] | . + {title: $r.title}] as $findings
  | ($findings | map(select(.blocking))) as $must | ($findings | map(select(.blocking | not))) as $may
  | [.[] | select(.answer) | . as $r | .answer.lessons // [] | .[] | {key: $r.key, text: .}] as $lessons
  | (map(if .said == "missing" then "- **\(.title):** no answer yet"
         else "- **\(.title):** \(if .said == "approved" then "approved" else "changes requested" end). \(.answer.summary // "" | line)" end)
     + ($plan.kept | group_by(.commit) | map("- Approved on \(.[0].commit[0:7]), and nothing of their subject changed since: \(map(.key | title) | join(", "))"))
     | join("\n"))
  + (if $must | length > 0 then "\n\n### To fix before merging\n" + ($must | list) else "" end)
  + (if $may | length > 0 then "\n\n### Not blocking\n" + ($may | list) else "" end)
  + (if $lessons | length > 0 then "\n\n### For the next reviews\n" + ($lessons | map("- **Lesson (\(.key)):** \(.text | line)") | join("\n")) else "" end)
  + ([.[] | select(.answer) | "- **\(.title):** \(.answer.not_checked // "not said" | line)" | select(test(":\\*\\* nothing\\.?$"; "i") | not)]
      | if length > 0 then "\n\n### Not checked\n" + join("\n") else "" end)
  + "\n\n<details><summary>What was checked</summary>\n"
  + (map(select(.answer) | "\n#### \(.title)\n"
      + (.answer.checklist // {} | to_entries | map("- **\(.key | gsub("_"; " "))**: \(.value | line)") | join("\n"))
      + "\n\nTried to break it:\n" + (.answer.tried // [] | map("- \(.case | line) → \(.outcome | line)") | join("\n"))
      + "\n\nFiles of its subject read: \(.answer.files // [] | map(select(.read | IN("not read", "read in my last answer") | not)) | length) of \(.answer.files // [] | length)\(.answer.files // [] | map(select(.read == "read in my last answer")) | length | if . > 0 then ", and \(.) in its last answer" else "" end). Also read: \(.answer.context // [] | join(", "))\n") | join(""))' "$all")
# GitHub refuses more than 65,536 characters. The findings come first, so only the end of the details can be cut.
[ "${#body}" -le 60000 ] || body="${body:0:60000}…

The rest was cut: too long for GitHub. [The whole answers]($RUN_URL) are kept 3 days."
body="$body
</details>"

# plan.sh reads these descriptions: only "Approved" and "Changes requested, every file read" say that the reviewer read all its files on this commit.
say_approved() { jq -r '.[] | select(.said == "approved") | .key' "$all" | while read -r key; do status "Claude review / $key" success "Approved"; done; }
# Approvals kept from an earlier commit are written on this one too, so that each commit shows them all.
jq -r --arg head "$HEAD" '.kept[] | select(.commit != $head) | "\(.key) \(.commit[0:7])"' <<< "$PLAN" |
  while read -r key commit; do status "Claude review / $key" success "Approved on $commit, nothing of its subject changed since"; done

if [ "$changes" -gt 0 ]; then
  # The review first: if it can't be posted, the status stays "being read" and the review is asked for again.
  review REQUEST_CHANGES "**Changes requested by Claude**

$body"
  say_approved
  jq -r '.[] | select(.said == "changes") | "\(.key) \(if .answer.unread == [] then "every file read" else "files left unread" end)"' "$all" |
    while read -r key how; do status "Claude review / $key" failure "Changes requested, $how"; done
  status "Claude approval" failure "Changes requested: $(titles changes)"
elif [ "$missing" -gt 0 ]; then
  # What was said is posted now: the next try asks only the ones that are missing. Otherwise said once for each commit.
  said=$(gh api "repos/$REPO/pulls/$NUMBER/reviews?per_page=100" |
    jq --arg head "$HEAD" 'any(.[]; .commit_id == $head and (.body | startswith("**Review not finished:**")))')
  if [ "$approved" -gt 0 ] || [ "$said" != true ]; then
    review COMMENT "**Review not finished:** no answer from $(titles missing) (usage limit, expired token, or a fault). [What happened]($RUN_URL). Not approved. They are asked again every hour by themselves; an expired token needs the owner.

$body"
  fi
  say_approved
  status "Claude approval" error "No answer yet: $(titles missing). Asked again every hour"
  echo "::error::No answer from $(titles missing)"
  exit 1
else
  # The statuses first: the review wakes the session that waits for it.
  say_approved
  status "Claude approval" success "Approved"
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
fi
