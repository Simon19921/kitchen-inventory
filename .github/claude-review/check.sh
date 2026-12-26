#!/usr/bin/env bash
# check.sh [project folder]: do the reviewers fit together? A mistake here would stop every merge, or leave a subject without a reviewer.
# Run by the workflow Check the reviewers, by the reviewer of Claude's instructions, and by hand after any change to a reviewer. It only reads.
set -euo pipefail
root=$(realpath "${1:-$(dirname "$0")/../..}")
list=$root/.github/claude-review/reviewers.json skills=$root/.claude/skills
bad=0
fault() { echo "FAULT: $*"; bad=1; }

jq -e 'type == "array" and all(.[]; (.key | test("^[a-z-]+$")) and .title and .agent and .files and (.words | type == "string"))' "$list" > /dev/null || { fault "reviewers.json: a field is missing"; exit 1; }
jq -r '.[] | .files, .words' "$list" | jq -Rn '[inputs as $re | "" | test($re)] | length' > /dev/null || fault "reviewers.json: a pattern is not valid"
jq -e 'any(.[]; .key == "results" and .always and .files == ".")' "$list" > /dev/null || fault "no reviewer reads every file of every change"
[ -z "$(jq -r '.[].key' "$list" | sort | uniq -d)" ] || fault "two reviewers have the same key"

seen=$(mktemp)
while IFS=$'\t' read -r key agent; do
  skill=$skills/my-review-$key/SKILL.md
  [ -f "$skill" ] || { fault "$key: no skill"; continue; }
  lines=$(sed -n 's/^| `\([a-z_]*\)` |.*/\1/p' "$skill")
  [ "$(wc -l <<< "$lines")" -ge 4 ] || fault "$key: a checklist of less than 4 lines"
  sed "s/$/ $key/" <<< "$lines" >> "$seen"
  # Short enough to be followed to the letter.
  [ "$(wc -l < "$skill")" -le 70 ] || fault "$key: the skill is over 70 lines"
  grep -qs "my-review-$key/SKILL.md" "$root/.claude/agents/$agent.md" || fault "$key: the agent $agent doesn't read its skill"
  [ -f "$skills/my-review-$key/LESSONS.md" ] || fault "$key: no lessons file"
done < <(jq -r '.[] | [.key, .agent] | @tsv' "$list")
while read -r line; do fault "two reviewers have the line $line: one subject, one reviewer"; done < <(cut -d' ' -f1 "$seen" | sort | uniq -d)

for file in "$skills"/my-review-*/LESSONS.md; do
  [ "$(wc -l < "$file")" -le 45 ] || fault "${file#"$root/"}: over 45 lines, join or drop some"
done
for folder in "$skills"/my-review-*/; do
  key=$(basename "$folder"); key=${key#my-review-}
  case $key in pr | main) continue ;; esac
  jq -e --arg key "$key" 'any(.[]; .key == $key)' "$list" > /dev/null || fault "my-review-$key: a skill without its reviewer in reviewers.json"
done
[ "$bad" = 0 ] && echo "$(jq length "$list") reviewers, $(wc -l < "$seen") checklist lines, all in order"
exit "$bad"
