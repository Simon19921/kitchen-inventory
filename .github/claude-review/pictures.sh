#!/usr/bin/env bash
# pictures.sh <checkout of main> <folder made by gather.sh>: the pictures of every screen that the CI of this change took, in pictures/.
# The change's code never runs here: CI runs it, without any secret. No pictures is not a failure: pictures.txt says why, and the review
# says it too. Needs REPO, HEAD and GH_TOKEN.
set -euo pipefail
repo=$1 work=$2 tries=${PICTURE_TRIES:-50}
mkdir -p "$work/pictures"
none() { echo "No pictures: $1" | tee "$work/pictures.txt"; exit 0; }

# A push of documents starts no CI: then the pictures of the commit before it are still right.
commit='' run=''
find_run() {
  local c
  for c in $(git -C "$repo" rev-list --first-parent --max-count=10 "$HEAD"); do
    ! git -C "$repo" diff --name-only "$c" "$HEAD" | grep -qvE '^docs/|\.md$' || return 0
    run=$(gh api "repos/$REPO/actions/workflows/ci.yml/runs?head_sha=$c&per_page=1" --jq '.workflow_runs[0].id // empty') || run=''
    [ -z "$run" ] || { commit=$c; return 0; }
  done
}
for ((i = 0; i < tries; i++)); do
  [ -n "$run" ] || find_run
  # CI starts with the push: nothing after three minutes means there is none.
  [ -n "$run" ] || [ "$i" -lt 6 ] || none "no CI run for this commit"
  if [ -n "$run" ]; then
    state=$(gh api "repos/$REPO/actions/runs/$run" --jq .status) || state=unknown
    [ "$state" != completed ] || break
  fi
  sleep "${PICTURE_WAIT:-30}"
done
[ "${state:-}" = completed ] || none "CI was not finished in time"

got=$(mktemp -d)
# In two bundles: every screen (e2e-shots), and narrow phones with large text (e2e-shots-flows).
gh run download "$run" -R "$REPO" -p 'e2e-shots*' -D "$got" 2> /dev/null || none "CI kept none (it skipped the browser tests, or stopped before the screens)"
# Plain pictures only: names are kept simple, links are left out.
find "$got" -type f -name '*.png' -size -5M | while read -r f; do
  cp "$f" "$work/pictures/$(basename "$f" | tr -cd 'A-Za-z0-9._-')"
done
n=$(find "$work/pictures" -name '*.png' | wc -l)
[ "$n" -gt 0 ] || none "CI kept none"
{ echo "$n pictures, taken by CI on ${commit:0:7} (look at those of the screens that the change can touch):"; ls "$work/pictures"; } > "$work/pictures.txt"
