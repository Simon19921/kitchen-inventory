#!/usr/bin/env bash
# review.sh <folder made by gather.sh>: prints Claude's answer (schema.json).
# --restricted: no commands, no web, files of that folder only, and none of the settings or hooks in it.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# The same skill every time, whole and as it is on main: given here, not left for Claude to open or not.
skill=$(awk 'n > 1; /^---$/ { n++ }' "$here/../../.claude/skills/my-review-pr/SKILL.md")
lessons=$(cat "$here/../../.claude/skills/my-review-pr/LESSONS.md")
[ -n "$skill" ] || { echo "::error::The my-review-pr skill is empty" >&2; exit 1; }
cd "$1"

ask() {
  local result
  result=$(claude -p "Review the change in the current folder. Follow every step of this skill.

$skill

$lessons" \
    --restricted --safe-mode --strict-mcp-config --tools Read,Grep,Glob \
    --model opus --effort xhigh --no-session-persistence \
    --output-format json --json-schema "$(cat "$here/schema.json")" < /dev/null) || true
  # Never the whole answer in the log: only what went wrong.
  jq -e 'select(.is_error == false) | .structured_output // empty' <<< "$result" || {
    echo "::error::No answer: $(jq -r '.result // .subtype // "unreadable"' <<< "$result" 2> /dev/null | head -c 300)" >&2
    return 1
  }
}

# An approval counts only if every changed file was read. Asked twice at most.
for _ in 1 2; do
  answer=$(ask) || exit 1
  missed=$(jq -r --rawfile names names.txt \
    '[.files[] | select(.read != "not read") | .file | ltrimstr("code/")] as $read
     | ($names | split("\n") | map(select(. != "" and . != "package-lock.json"))) - $read | .[]' <<< "$answer")
  if [ -z "$missed" ] || [ "$(jq -r .verdict <<< "$answer")" != approve ]; then
    printf '%s\n' "$answer"
    exit 0
  fi
  echo "::warning::Files not read: $(tr '\n' ' ' <<< "$missed")" >&2
done
echo "::error::The review left files unread twice" >&2
exit 1
