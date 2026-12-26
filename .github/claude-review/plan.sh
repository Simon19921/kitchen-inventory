#!/usr/bin/env bash
# plan.sh <checkout of main>: which reviewers must look now, as one line of JSON:
#   {"run": ["security", ...], "kept": [{"key": "texts", "commit": "<sha>"}, ...], "since": {"results": "<sha>", ...}}
# "since": for each one that looks again, the newest commit on which it answered itself after reading every file of its subject. Its second
# look starts from what changed since (owner request 2026-12-26: reviews use less of the plan; my-review-pr, "On a second look").
# An approval only carried over to a commit, or a no given with files left unread, is not such an answer: verdict.sh words them differently.
# An approval is kept when nothing of that reviewer's subject changed since, and none of the files it was given: the ones that see the whole
# change always look again. So a retry asks only those that had no answer, and a small fix doesn't start all of them again.
# A reviewer whose last word wasn't yes stays until it says yes, even when the change no longer touches its subject.
# Needs REPO, HEAD and GH_TOKEN.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$1
git -C "$repo" fetch -q origin main "$HEAD"
base=$(git -C "$repo" merge-base origin/main "$HEAD")
needed=$(bash "$here/select.sh" pick "$repo" "$base" "$HEAD")
# These lists can be too long for a command line, so they travel as files.
given=$(mktemp) moved=$(mktemp)
trap 'rm -f "$given" "$moved"' EXIT
bash "$here/select.sh" all "$repo" "$base" "$HEAD" > "$given"

# The newest answer of each reviewer on one commit. Only what this workflow wrote counts.
answers() {
  gh api "repos/$REPO/commits/$1/statuses?per_page=100" | jq -c '
    [.[] | select(.creator.login == "github-actions[bot]" and (.context | startswith("Claude review / ")))]
    | reduce reverse[] as $s ({}; .[$s.context | ltrimstr("Claude review / ")] = {state: $s.state, full: ([$s.state, $s.description] | IN(["success", "Approved"], ["failure", "Changes requested, every file read"]))})'
}
known='{}' # {"texts": {"state": "success", "commit": "<sha>"}}
looked='{}' # {"texts": "<sha>"}: the newest commit it read in full (see "since"), also this one when its author asks again without a push
for commit in $(git -C "$repo" rev-list --first-parent --max-count=20 "$base..$HEAD"); do
  here_answers=$(answers "$commit")
  [ "$here_answers" != '{}' ] || continue
  changed=$(bash "$here/select.sh" pick "$repo" "$commit" "$HEAD")
  git -C "$repo" -c core.quotePath=false diff --name-only --no-renames "$commit" "$HEAD" | jq -Rnc '[inputs]' > "$moved"
  known=$(jq -nc --slurpfile given "$given" --slurpfile moved "$moved" --argjson known "$known" --argjson new "$here_answers" --argjson changed "$changed" --arg commit "$commit" --arg head "$HEAD" '
    $known + ($new | to_entries | map(select($known[.key] == null)
      | {key, value: {state: .value.state, commit: $commit, again: ($commit != $head and ((.key | IN($changed[])) or ($given[0][.key] // [] | any(IN($moved[0][])))))}}) | from_entries)')
  looked=$(jq -nc --argjson looked "$looked" --argjson new "$here_answers" --arg commit "$commit" '
    $looked + ($new | to_entries | map(select($looked[.key] == null and .value.full))
      | map({key, value: $commit}) | from_entries)')
done
jq -nc --argjson needed "$needed" --argjson known "$known" --argjson looked "$looked" --slurpfile list "$here/reviewers.json" '
  [$list[0][].key | select(IN($needed[]) or ($known[.] != null and $known[.].state != "success"))] as $needed
  | ($needed | map(select($known[.].state == "success" and ($known[.].again | not)))) as $kept
  | {run: ($needed - $kept), kept: ($kept | map({key: ., commit: $known[.].commit})),
     since: ($needed - $kept | map(select($looked[.])) | map({key: ., value: $looked[.]}) | from_entries)}'
