#!/usr/bin/env bash
# review.sh <folder made by gather.sh>: prints Claude's answer (schema.json).
# --restricted: no commands, no web, files of that folder only, and none of the settings or hooks in it.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$1"
result=$(claude -p "$(cat "$here/prompt.md")" \
  --restricted --safe-mode --strict-mcp-config --tools Read,Grep,Glob \
  --model sonnet --no-session-persistence \
  --output-format json --json-schema "$(cat "$here/schema.json")" < /dev/null) || true
# Never the whole answer in the log: only what went wrong.
jq -e 'select(.is_error == false) | .structured_output // empty' <<< "$result" || {
  echo "::error::No answer: $(jq -r '.result // .subtype // "unreadable"' <<< "$result" 2> /dev/null | head -c 300)" >&2
  exit 1
}
