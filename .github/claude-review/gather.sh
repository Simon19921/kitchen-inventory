#!/usr/bin/env bash
# gather.sh <checkout of main> <folder to make> <reviewer>
# Puts everything one reviewer reads in one folder: the change, the code after it, the discussion,
# and main's own rules. Needs REPO, NUMBER, HEAD and GH_TOKEN.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
main=$(realpath "$1") work=$2 reviewer=$3
mkdir -p "$work"
work=$(realpath "$work")

git -C "$main" fetch -q origin main "$HEAD"
# Links are written as plain files, so none can point outside the folder.
git -C "$main" -c core.symlinks=false worktree add -q --detach "$work/code" "$HEAD"
cp "$main/CLAUDE.md" "$work/RULES.md"

base=$(git -C "$main" merge-base origin/main "$HEAD")
git -C "$main" log --reverse --format='%h %s%n%b' "$base..$HEAD" > "$work/commits.txt"
git -C "$main" -c core.quotePath=false diff --name-only --no-renames "$base" "$HEAD" > "$work/names.txt"
bash "$here/select.sh" files "$main" "$base" "$HEAD" "$reviewer" > "$work/yours.txt"
# Asked again about a change that no longer touches its subject (plan.sh): it must still account for files, so all of them.
[ -s "$work/yours.txt" ] || cp "$work/names.txt" "$work/yours.txt"
git -C "$main" diff --stat=200 "$base" "$HEAD" > "$work/files.txt"
git -C "$main" diff "$base" "$HEAD" -- . ':(exclude)package-lock.json' > "$work/change.diff"
# The lock file is thousands of lines: only which packages come in, and from where.
packages() { # <from> <to>
  git -C "$main" diff -U0 "$1" "$2" -- package-lock.json | { grep -E '^[+-] +"(node_modules/.*|version|resolved|hasInstallScript)":' || true; }
}
packages "$base" "$HEAD" > "$work/packages.txt"

# A second look (my-review-pr): what changed since this reviewer's last full answer (SINCE, from plan.sh).
# Everything is read again when that commit is no longer in the branch (rewritten history), or when main has changed since then which files
# a reviewer gets: what it was given then can't be worked out any more. --first-parent: the date of the merge that brought it to main, not
# of the commit written before on its branch, because other pull requests are reviewed with the old list in between.
chosen_at=$(git -C "$main" log -1 --first-parent --format=%ct origin/main -- .github/claude-review/reviewers.json .github/claude-review/select.sh)
if [ -n "${SINCE:-}" ] && [[ "$SINCE" =~ ^[0-9a-f]{40}$ ]] && git -C "$main" merge-base --is-ancestor "$SINCE" "$HEAD" 2> /dev/null &&
  [ "$(git -C "$main" log -1 --format=%ct "$SINCE")" -ge "${chosen_at:-0}" ]; then
  was=$(git -C "$main" merge-base origin/main "$SINCE")
  names() { git -C "$main" -c core.quotePath=false diff --name-only --no-renames "$@"; }
  # The files of the change as it is now and as it was then: one that was taken out since is only in the second list. main's own changes stay out.
  mapfile -d '' -t ours < <({ names -z "$base" "$HEAD"; names -z "$was" "$SINCE"; } | sort -zu)
  : > "$work/since.diff"
  : > "$work/since-names.txt"
  if [ "${#ours[@]}" -gt 0 ]; then
    git -C "$main" -c core.quotePath=false diff "$SINCE" "$HEAD" -- "${ours[@]/#/:(literal)}" ':(exclude,top,literal)package-lock.json' > "$work/since.diff"
    names "$SINCE" "$HEAD" -- "${ours[@]/#/:(literal)}" > "$work/since-names.txt"
  fi
  packages "$SINCE" "$HEAD" > "$work/since-packages.txt"
  # What it was given to read then, and that didn't move: only these may be marked "read in my last answer" (review.sh).
  bash "$here/select.sh" files "$main" "$was" "$SINCE" "$reviewer" > "$work/before-all.txt"
  [ -s "$work/before-all.txt" ] || names "$was" "$SINCE" > "$work/before-all.txt"
  # Also a file that main changed since: a merge that kept the branch's version now undoes what main brought, though the file is the same.
  { names "$SINCE" "$HEAD"; names "$was" "$base"; } > "$work/moved.txt"
  { grep -vxFf "$work/moved.txt" "$work/before-all.txt" || true; } > "$work/before.txt"
  rm "$work/before-all.txt" "$work/moved.txt"
  {
    echo "Your last answer was on ${SINCE:0:7}. Changed since, in the files of this change, now or then (their lines are in since.diff):"
    if [ -s "$work/since-names.txt" ]; then sed 's/^/- /' "$work/since-names.txt"; else echo "- nothing"; fi
    if grep -qx package-lock.json "$work/since-names.txt"; then echo "package-lock.json is not in since.diff: its packages that changed since are in since-packages.txt."; fi
    if [ "${#ours[@]}" -gt 0 ]; then names "$was" "$base" -- "${ours[@]/#/:(literal)}" | sed 's/^/main changed it too, so read its whole difference in change.diff again: /'; fi
    if [ "$was" != "$base" ]; then echo "main was merged in since: what only main brought is not listed here."; fi
  } > "$work/since.txt"
  rm "$work/since-names.txt"
fi

# The repo is public, anyone can comment: keep only the owner and the reviewer (GitHub app
# "Second Look Reviewer"; github-actions before 2026-12-24, and when the app can't be used).
known='select((.user.login | IN("second-look-reviewer[bot]", "github-actions[bot]")) or .author_association == "OWNER")'
{
  gh api "repos/$REPO/pulls/$NUMBER" --jq '"# \(.title)\n\n\(.body // "")\n"'
  gh api "repos/$REPO/pulls/$NUMBER/reviews?per_page=100" \
    --jq ".[] | $known | \"## Review by \(.user.login) on \(.commit_id[0:7]), \(.submitted_at)\n\n\(.body)\n\""
  gh api "repos/$REPO/issues/$NUMBER/comments?per_page=100" \
    --jq ".[] | $known | \"## Comment by \(.user.login), \(.created_at)\n\n\(.body)\n\""
  gh api "repos/$REPO/pulls/$NUMBER/comments?per_page=100" \
    --jq ".[] | $known | \"## Comment by \(.user.login) on \(.path), \(.created_at)\n\n\(.body)\n\""
} | sed '/^<details><summary>What was checked/,/<\/details>$/d' > "$work/discussion.md" # their long lists are not needed again

case $reviewer in
  # Do the reviewers still fit together after this change?
  claude-files) bash "$here/check.sh" "$work/code" > "$work/reviewers-check.txt" 2>&1 || true ;;
esac
if jq -e --arg key "$reviewer" 'any(.[]; .key == $key and .pictures)' "$here/reviewers.json" > /dev/null; then
  bash "$here/pictures.sh" "$main" "$work"
fi
