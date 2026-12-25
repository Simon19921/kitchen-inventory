#!/usr/bin/env bash
# Which reviewers a change needs (reviewers.json), in that order. A script and not Claude decides, so the same change always gets the same ones.
#   select.sh pick <repo> <from> <to>   ["security", ...]
#   select.sh files <key> < names       the files that this reviewer must read
# A reviewer is needed when one of its "files" changed, or when a changed line of code has one of its "words". "always": every change.
# A file that no list knows (a new kind of file) calls all of them, so nothing new goes in without being looked at.
set -euo pipefail
list=$(cd "$(dirname "$0")" && pwd)/reviewers.json
# Changing only a test calls the reviewer of tests and the two that see everything.
tests='\.test\.|^e2e/|^supabase/tests/'

case $1 in
  files)
    jq -rR --arg key "$2" --slurpfile list "$list" '($list[0][] | select(.key == $key) | .files) as $re | select(. != "" and test($re))'
    ;;
  pick)
    names=$(mktemp) lines=$(mktemp)
    trap 'rm -f "$names" "$lines"' EXIT
    git -C "$2" -c core.quotePath=false diff --name-only --no-renames "$3" "$4" > "$names"
    # Words are looked for in the app's code only: documents talk about everything.
    git -C "$2" diff -U0 --no-renames "$3" "$4" -- apps supabase android ai \
      ':(exclude)*.md' ':(exclude)*.test.*' ':(exclude)supabase/tests' ':(exclude)*.data.json' > "$lines"
    jq -nc --rawfile names "$names" --rawfile lines "$lines" --arg tests "$tests" --slurpfile list "$list" '
      ($names | split("\n") | map(select(. != ""))) as $all
      | ($all | map(select(test($tests) | not))) as $code
      | ($lines | split("\n") | map(select(test("^[+-](?![+-]{2} )")))) as $changed
      | $list[0] as $reviewers
      | any($all[]; . as $f | all($reviewers[] | select(.always | not); .files as $re | $f | test($re) | not)
          and ($f | test($reviewers[] | select(.key == "rules") | .files) | not)) as $unknown
      | [$reviewers[] | . as $r | select(
          $r.always or $unknown
          or any((if $r.key == "tests" then $all else $code end)[]; test($r.files))
          or ($r.words != "" and any($changed[]; test($r.words; "i")))) | .key]'
    ;;
esac
