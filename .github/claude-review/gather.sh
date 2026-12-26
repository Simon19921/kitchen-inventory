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
# The lock file is thousands of lines: only which packages come in, and from where.
git -C "$main" diff "$base" "$HEAD" -- . ':(exclude)package-lock.json' > "$work/change.diff"
git -C "$main" diff -U0 "$base" "$HEAD" -- package-lock.json |
  { grep -E '^[+-] +"(node_modules/.*|version|resolved|hasInstallScript)":' || true; } > "$work/packages.txt"

# A second look (my-review-pr): what changed since this reviewer's last yes or no (SINCE, from plan.sh), in the files of the change.
# Not when that commit is no longer in the branch (rewritten history): then everything is read again.
if [ -n "${SINCE:-}" ] && [[ "$SINCE" =~ ^[0-9a-f]{40}$ ]] && git -C "$main" merge-base --is-ancestor "$SINCE" "$HEAD" 2> /dev/null; then
  mapfile -t ours < <(grep -vx 'package-lock.json' "$work/names.txt" || true)
  if [ "${#ours[@]}" -gt 0 ]; then
    git -C "$main" -c core.quotePath=false diff "$SINCE" "$HEAD" -- "${ours[@]/#/:(literal)}" > "$work/since.diff"
    echo "Your last answer was on ${SINCE:0:7}. since.diff: what changed since, in the files of this change." > "$work/since.txt"
  fi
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
