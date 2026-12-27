#!/usr/bin/env bash
# test-list.sh <claude-tools>: does this project's list (.github/claude-review.json) call the right reviewers? Tried on made-up changes, with the
# shared script that chooses them. Run by .github/workflows/check-reviewers.yml. The scripts themselves are tested in claude-tools.
set -euo pipefail
tools=$(cd "$1" && pwd)
list=$(cd "$(dirname "$0")/../../.." && pwd)/.github/claude-review.json
repo=$(mktemp -d)
export PROJECT=$repo
trap 'rm -rf "$repo"' EXIT
bad=0
is() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1"$'\n'"        got:      $2"$'\n'"        expected: $3"; bad=1; fi; }

cd "$repo"
git init -q -b main .
mkdir .github && cp "$list" .github/
put() { mkdir -p "$(dirname "$1")"; printf '%s\n' "$2" >> "$1"; }
save() { git add -A; git -c user.name=t -c user.email=t@t -c commit.gpgsign=false commit -qm x; git rev-parse HEAD; }
pick() { bash "$tools/review/select.sh" pick "$1" "$2"; }
files() { bash "$tools/review/select.sh" files "$1" "$2" "$3" | xargs; }
# has <reviewers of a change> <the ones it must call>: those of them that are called.
has() { jq -c --argjson want "$2" '. as $got | $want | map(select(. as $k | $got | index($k)))' <<< "$1"; }

put README.md a; put apps/web/src/lib/zoom.ts a; base=$(save)
put docs/GUIDE.md b; docs=$(save)
is "documents only: the two that see everything" "$(pick "$base" "$docs")" '["results","rules"]'
put .claude/skills/x/SKILL.md 'await delete expiry'; claude=$(save)
is "instructions for Claude, whatever words are in them" "$(pick "$docs" "$claude")" '["claude-files","results","rules"]'
put apps/web/src/A.test.tsx 'await delete'; test=$(save)
is "a test only" "$(pick "$claude" "$test")" '["tests","results","rules"]'
put supabase/migrations/1.sql a; sql=$(save)
want='["security","saved-data","food-safety","database"]'
is "a migration calls security, saved data, food dates and database" "$(has "$(pick "$test" "$sql")" "$want")" "$want"
put apps/web/src/components/Row.tsx '<p className="x">'; screen=$(save)
want='["screens","accessibility","texts"]'
is "a component calls the three reviewers of screens" "$(has "$(pick "$sql" "$screen")" "$want")" "$want"
put apps/web/src/lib/zoom.ts 'const d = expiryDate(x)'; words=$(save)
is "a word about dates in another file calls food safety" "$(has "$(pick "$screen" "$words")" '["food-safety"]')" '["food-safety"]'
is "and that file is in its list of files to read" "$(files "$screen" "$words" food-safety)" apps/web/src/lib/zoom.ts
put supabase/functions/x/deno.json '"a": "jsr:@b/c"'; deno=$(save)
is "a package of a server function calls the reviewer of packages" "$(has "$(pick "$words" "$deno")" '["delivery"]')" '["delivery"]'
put apps/web/src/lib/zoom.ts 'import a from "npm:a@1.0.0"'; code=$(save)
is "and so does one written in the code" "$(has "$(pick "$deno" "$code")" '["delivery"]')" '["delivery"]'
put newthing/engine.ts a; put docs/GUIDE.md z; new=$(save)
is "code in a new folder calls all of them" "$(pick "$code" "$new" | jq length)" "$(jq '.reviewers | length' "$list")"
is "and each one must read the whole change" "$(files "$code" "$new" security)" "docs/GUIDE.md newthing/engine.ts"
git rm -q apps/web/src/lib/zoom.ts; gone=$(save)
is "a removed line counts as well" "$(files "$new" "$gone" food-safety)" apps/web/src/lib/zoom.ts

[ "$bad" = 0 ] && echo "All good"
exit "$bad"
