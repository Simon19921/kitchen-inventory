#!/usr/bin/env bash
# review.sh <folder made by gather.sh>: prints Claude's answer (schema.json).
# --restricted: no commands, no web, files of that folder only, and none of the settings or hooks in it.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# The same skill every time, whole and as it is on main: given here, not left for Claude to open or not.
skill=$(awk 'n > 1; /^---$/ { n++ }' "$here/../../.claude/skills/my-review-pr/SKILL.md")
[ -n "$skill" ] || { echo "::error::The my-review-pr skill is empty" >&2; exit 1; }
cd "$1"
result=$(claude -p "Review the change in the current folder. Follow every step of this skill.

$skill" \
  --restricted --safe-mode --strict-mcp-config --tools Read,Grep,Glob \
  --model opus --no-session-persistence \
  --output-format json --json-schema "$(cat "$here/schema.json")" < /dev/null) || true
# Never the whole answer in the log: only what went wrong.
jq -e 'select(.is_error == false) | .structured_output // empty' <<< "$result" || {
  echo "::error::No answer: $(jq -r '.result // .subtype // "unreadable"' <<< "$result" 2> /dev/null | head -c 300)" >&2
  exit 1
}
