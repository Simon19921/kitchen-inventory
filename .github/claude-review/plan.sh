#!/usr/bin/env bash
# plan.sh <checkout of main>: which reviewers must look now, as one line of JSON:
#   {"run": ["security", ...], "kept": [{"key": "texts", "commit": "<sha>"}, ...], "since": {"results": "<sha>", ...}}
# "since": for each one that looks again, the newest earlier commit it said yes or no to. Its second look starts from what changed since
# (owner request 2026-12-26: reviews use less of the plan; my-review-pr, "On a second look").
# An approval is kept when nothing of that reviewer's subject changed since: the ones that see the whole change always look
# again. So a retry asks only those that had no answer, and a small fix doesn't start all of them again.
# Needs REPO, HEAD and GH_TOKEN.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$1
git -C "$repo" fetch -q origin main "$HEAD"
base=$(git -C "$repo" merge-base origin/main "$HEAD")
needed=$(bash "$here/select.sh" pick "$repo" "$base" "$HEAD")

# The newest answer of each reviewer on one commit. Only what this workflow wrote counts.
answers() {
  gh api "repos/$REPO/commits/$1/statuses?per_page=100" | jq -c '
    [.[] | select(.creator.login == "github-actions[bot]" and (.context | startswith("Claude review / ")))]
    | reduce reverse[] as $s ({}; .[$s.context | ltrimstr("Claude review / ")] = $s.state)'
}
known='{}' # {"texts": {"state": "success", "commit": "<sha>"}}
looked='{}' # {"texts": "<sha>"}: the newest earlier commit with a yes or a no from it
for commit in $(git -C "$repo" rev-list --first-parent --max-count=20 "$base..$HEAD"); do
  here_answers=$(answers "$commit")
  [ "$here_answers" != '{}' ] || continue
  changed=$(bash "$here/select.sh" pick "$repo" "$commit" "$HEAD")
  known=$(jq -nc --argjson known "$known" --argjson new "$here_answers" --argjson changed "$changed" --arg commit "$commit" --arg head "$HEAD" '
    $known + ($new | to_entries | map(select($known[.key] == null)
      | {key, value: {state: .value, commit: $commit, again: ($commit != $head and (.key | IN($changed[])))}}) | from_entries)')
  looked=$(jq -nc --argjson looked "$looked" --argjson new "$here_answers" --arg commit "$commit" --arg head "$HEAD" '
    $looked + ($new | to_entries | map(select($looked[.key] == null and $commit != $head and (.value | IN("success", "failure"))))
      | map({key, value: $commit}) | from_entries)')
done
jq -nc --argjson needed "$needed" --argjson known "$known" --argjson looked "$looked" '
  ($needed | map(select($known[.].state == "success" and ($known[.].again | not)))) as $kept
  | {run: ($needed - $kept), kept: ($kept | map({key: ., commit: $known[.].commit})),
     since: ($needed - $kept | map(select($looked[.])) | map({key: ., value: $looked[.]}) | from_entries)}'
