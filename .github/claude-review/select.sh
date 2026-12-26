#!/usr/bin/env bash
# Which reviewers a change needs (reviewers.json), in that order, and which files each one must read. A script and not Claude decides, so the
# same change always gets the same ones.
#   select.sh pick <repo> <from> <to>          ["security", ...]
#   select.sh files <repo> <from> <to> <key>   the files that this reviewer must read, one a line
#   select.sh all <repo> <from> <to>           {"security": ["file", ...], ...}: the files of every reviewer
# A file belongs to a reviewer when its path is in the reviewer's "files", or when one of its changed lines has one of the "words".
# "always": called by every change. A file in a place that nobody knows (a new folder, a new file at the root) belongs to all of them, so nothing
# new goes in without being looked at.
set -euo pipefail
list=$(cd "$(dirname "$0")" && pwd)/reviewers.json
# A new folder is added here once reviewers.json covers it.
places='^(\.claude|\.github|ai|android|apps/web|data|docs|e2e|supabase)/|^(README|CLAUDE)\.md$|^(package|package-lock)\.json$|^(LICENSE|wrangler\.jsonc|\.env\.example|\.gitattributes|\.gitignore|\.nvmrc)$'
# A test belongs to the reviewer of tests and to the one that reads everything.
tests='\.test\.|^e2e/|^supabase/tests/'

names=$(mktemp) lines=$(mktemp)
trap 'rm -f "$names" "$lines"' EXIT
git -C "$2" -c core.quotePath=false diff --name-only --no-renames "$3" "$4" > "$names"
# Words are looked for in the app's code only: documents talk about everything.
git -C "$2" -c core.quotePath=false diff -U0 --no-renames "$3" "$4" -- apps supabase android ai \
  ':(exclude)*.md' ':(exclude)*.test.*' ':(exclude)supabase/tests' ':(exclude)*.data.json' > "$lines"

belongs=$(jq -nc --rawfile names "$names" --rawfile lines "$lines" --arg tests "$tests" --arg places "$places" --slurpfile list "$list" '
  $list[0] as $reviewers
  | ($names | split("\n") | map(select(. != ""))) as $all
  # {"path": ["+changed line", ...]}
  | (reduce ($lines | split("\n")[]) as $l ({at: "", of: {}};
      if ($l | startswith("diff --git a/")) then .at = ($l | ltrimstr("diff --git a/") | .[0:((length - 3) / 2 | floor)])
      elif ($l | test("^[+-](?![+-]{2} )")) then .of[.at] += [$l] else . end) | .of) as $changed
  | [$all[] | select((test($places) | not) or (. as $f | all($reviewers[] | select(.key != "results"); .files as $re | $f | test($re) | not)))] as $unknown
  | [$reviewers[] | . as $r | {key, value: {always, files: [$all[] | . as $f | select(
      ($unknown | length > 0)
      or ($r.files == ".")
      or (($r.key == "tests" or $r.key == "rules" or (test($tests) | not)) and test($r.files))
      or ($r.words != "" and any($changed[$f] // [] | .[]; test($r.words; "i"))))]}}] | from_entries')

case $1 in
  pick) jq -c 'to_entries | map(select(.value.always or (.value.files | length > 0)) | .key)' <<< "$belongs" ;;
  all) jq -c 'map_values(.files)' <<< "$belongs" ;;
  files) jq -r --arg key "$5" '.[$key].files[]' <<< "$belongs" ;;
esac
