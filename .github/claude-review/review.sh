#!/usr/bin/env bash
# review.sh <folder made by gather.sh> <reviewer>: prints that reviewer's answer (schema.json).
# --restricted: no commands, no web, files of that folder only, and none of the settings or hooks in it.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
skills=$here/../../.claude/skills
key=$2
title=$(jq -r --arg key "$key" '.[] | select(.key == $key) | .title' "$here/reviewers.json")
[ -n "$title" ] || { echo "::error::No reviewer called $key" >&2; exit 1; }
# The same method for all, then the subject, whole and as they are on main: given here, not left for Claude to open or not.
text() { awk 'n > 1; /^---$/ { n++ }' "$1"; }
method=$(text "$skills/my-review-pr/SKILL.md")
subject=$(text "$skills/my-review-$key/SKILL.md")
[ -n "$method" ] && [ -n "$subject" ] || { echo "::error::A skill of the reviewer $key is empty" >&2; exit 1; }
lessons=$(cat "$skills/my-review-pr/LESSONS.md" "$skills/my-review-$key/LESSONS.md")
# One answer for each line of the subject's checklist, none left out.
lines=$(sed -n 's/^| `\([a-z_]*\)` |.*/\1/p' "$skills/my-review-$key/SKILL.md" | jq -Rnc '[inputs]')
[ "$lines" != '[]' ] || { echo "::error::The reviewer $key has no checklist" >&2; exit 1; }
schema=$(jq -c --argjson lines "$lines" '.properties.checklist += {required: $lines, properties: ($lines | map({key: ., value: {type: "string"}}) | from_entries)}' "$here/schema.json")
cd "$1"

ask() {
  local result
  result=$(claude -p "You are the reviewer of one subject: $title. Review the change in the current folder. Follow every step of the method, for your subject.

# The method

$method

# Your subject

$subject

$lessons" \
    --restricted --safe-mode --strict-mcp-config --tools Read,Grep,Glob \
    --model opus --effort medium --no-session-persistence \
    --output-format json --json-schema "$schema" < /dev/null) || true
  # What it used, to see which reviewers cost the most. Never the whole answer in the log: only what went wrong.
  # "New" is read for the first time, "again" is what each step reads once more, which counts about ten times less. The value at the API's
  # prices adds them up fairly, to compare reviewers: nothing is billed, it is the owner's plan.
  jq -r --arg title "$title" 'def k: (. // 0) / 1000 | round | "\(.)k";
    "\($title): \(.num_turns // 0) steps, \((.duration_ms // 0) / 60000 | . * 10 | round / 10) min, new \((.usage.input_tokens // 0) + (.usage.cache_creation_input_tokens // 0) | k), again \(.usage.cache_read_input_tokens | k), wrote \(.usage.output_tokens | k), worth $\((.total_cost_usd // 0) * 100 | round / 100)"' \
    <<< "$result" 2> /dev/null | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}" >&2 || true
  jq -e 'select(.is_error == false) | .structured_output // empty' <<< "$result" || {
    echo "::error::No answer: $(jq -r '.result // .subtype // "unreadable"' <<< "$result" 2> /dev/null | head -c 300)" >&2
    return 1
  }
}

# An approval counts only if every file of its subject was read: now, or in its last answer for a file of before.txt (gather.sh), which it was
# given then and that didn't change since. Asked twice at most. A no may leave files unread: "unread" says which, so that the next look
# doesn't start from it (verdict.sh, plan.sh).
[ -f before.txt ] || : > before.txt
for _ in 1 2; do
  answer=$(ask) || exit 1
  missed=$(jq -r --rawfile yours yours.txt --rawfile before before.txt \
    '($before | split("\n")) as $before
     | [.files[] | (.file | ltrimstr("code/")) as $f
        | select(.read != "not read" and (.read != "read in my last answer" or ($f | IN($before[])))) | $f] as $read
     | ($yours | split("\n") | map(select(. != "" and . != "package-lock.json"))) - $read | .[]' <<< "$answer")
  if [ -z "$missed" ] || [ "$(jq -r .verdict <<< "$answer")" != approve ]; then
    jq -c --arg missed "$missed" '.unread = ($missed | split("\n") | map(select(. != "")))' <<< "$answer"
    exit 0
  fi
  echo "::warning::Files not read: $(tr '\n' ' ' <<< "$missed")" >&2
done
echo "::error::The review left files unread twice" >&2
exit 1
