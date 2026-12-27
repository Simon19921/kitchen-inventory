#!/usr/bin/env bash
# test.sh: the scripts of the reviewers, with a stand-in for GitHub. Above all: nothing but a yes from every reviewer ever gives the approval.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
bad=0
is() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1"$'\n'"        got:      $2"$'\n'"        expected: $3"; bad=1; fi; }

# The stand-in: writes down what is sent, answers with files.
mkdir -p "$tmp/bin" "$tmp/statuses"
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
case "$*" in
  *"/statuses/"*) for a in "$@"; do case $a in state=* | context=*) printf '%s ' "${a#*=}" ;; esac; done >> "$FAKE/sent"; echo >> "$FAKE/sent" ;;
  *"/commits/"*"/statuses"*) # An answer that comes only after a few looks, as on GitHub.
    if [ -e "$FAKE/sent" ] && [ -e "$FAKE/late" ]; then echo >> "$FAKE/late"; if [ "$(wc -l < "$FAKE/late")" -ge 3 ]; then rm "$FAKE/late"; mv "$FAKE/late-answer" "$FAKE/statuses/abc"; fi; fi
    sha=${2#*/commits/}; cat "$FAKE/statuses/${sha%%/*}" 2> /dev/null || echo '[]' ;;
  *"/reviews --input -"*) [ ! -e "$FAKE/no-review" ] || exit 1; json=$(cat); jq -r .event <<< "$json" >> "$FAKE/sent"; jq -r .body <<< "$json" > "$FAKE/body" ;;
  *"/actions/runs/"*) cat "$FAKE/run" ;;
  # The review that was asked answers at once, when a test gave it an answer.
  *"/dispatches"*) echo "asked ${!###*=}" >> "$FAKE/sent"; case ${!###*=} in 1) sha=abc ;; *) sha=def ;; esac; [ ! -e "$FAKE/answer.$sha" ] || mv "$FAKE/answer.$sha" "$FAKE/statuses/$sha" ;;
  *"/pulls?state=open"*) cat "$FAKE/pulls" ;;
  # One pull request, as it is now. "meanwhile" replaces the list once the first review was asked: a push, a merge.
  *"/pulls/"[0-9]) if [ -e "$FAKE/meanwhile" ] && [ -e "$FAKE/sent" ]; then mv "$FAKE/meanwhile" "$FAKE/pulls"; fi
    jq --argjson n "${2##*/}" '.[] | select(.number == $n)' "$FAKE/pulls" ;;
  *"/reviews?per_page=100"*) case "$*" in *--jq*) ;; *) cat "$FAKE/reviews" 2> /dev/null || echo '[]' ;; esac ;;
esac
GH
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" FAKE=$tmp REPO=o/r NUMBER=1 RUN_URL=https://run

# --- Which reviewers ---
repo=$tmp/repo
git init -q -b main "$repo"
g() { git -C "$repo" -c user.name=t -c user.email=t@t -c commit.gpgsign=false "$@"; }
put() { mkdir -p "$repo/$(dirname "$1")"; printf '%s\n' "$2" >> "$repo/$1"; }
save() { g add -A; g commit -qm x; g rev-parse HEAD; }
pick() { bash "$here/select.sh" pick "$repo" "$1" "$2"; }
put README.md a; put apps/web/src/lib/zoom.ts a; base=$(save)
g update-ref refs/remotes/origin/main "$base"; g remote add origin "$repo"
g checkout -qb work

put docs/GUIDE.md b; docs=$(save)
is "documents only: the two that see everything" "$(pick "$base" "$docs")" '["results","rules"]'
put .claude/skills/x/SKILL.md 'await delete expiry'; claude=$(save)
is "instructions for Claude, whatever words are in them" "$(pick "$docs" "$claude")" '["claude-files","results","rules"]'
put apps/web/src/A.test.tsx 'await delete'; test=$(save)
is "a test only" "$(pick "$claude" "$test")" '["tests","results","rules"]'
put supabase/migrations/1.sql a; sql=$(save)
is "a migration calls security, saved data, food dates and database" "$(pick "$test" "$sql" | jq -c '.[:4]')" '["security","saved-data","food-safety","database"]'
put apps/web/src/components/Row.tsx '<p className="x">'; screen=$(save)
is "a component calls the three reviewers of screens" "$(pick "$sql" "$screen" | jq -c '. - (. - ["screens","accessibility","texts"])')" '["screens","accessibility","texts"]'
put apps/web/src/lib/zoom.ts 'const d = expiryDate(x)'; words=$(save)
is "a word in a file of another subject calls its reviewer" "$(pick "$screen" "$words" | jq 'index("food-safety") != null')" true
is "and that file is in its list of files to read" "$(bash "$here/select.sh" files "$repo" "$screen" "$words" food-safety)" apps/web/src/lib/zoom.ts
put supabase/functions/x/deno.json '"a": "jsr:@b/c"'; deno=$(save)
is "a package of a server function calls the reviewer of packages" "$(pick "$words" "$deno" | jq 'index("delivery") != null')" true
put apps/web/src/lib/zoom.ts 'import a from "npm:a@1.0.0"'; words=$(save)
is "and so does one written in the code" "$(pick "$deno" "$words" | jq 'index("delivery") != null')" true
put newthing/engine.ts a; put docs/GUIDE.md z; new=$(save)
is "code in a new folder calls all of them" "$(pick "$words" "$new" | jq length)" "$(jq length "$here/reviewers.json")"
is "and each one must read the whole change" "$(bash "$here/select.sh" files "$repo" "$words" "$new" security | xargs)" "docs/GUIDE.md newthing/engine.ts"
g rm -q apps/web/src/lib/zoom.ts; gone=$(save)
is "a removed line counts as well" "$(bash "$here/select.sh" files "$repo" "$new" "$gone" food-safety)" apps/web/src/lib/zoom.ts

# --- Approvals kept ---
export HEAD=$docs
says() { jq -n --arg by "${3:-github-actions[bot]}" --arg state "$2" '$ARGS.positional | map({context: "Claude review / \(.)", state: $state, creator: {login: $by}})' --args $4 > "$tmp/statuses/$1"; }
plan() { bash "$here/plan.sh" "$repo" 2> /dev/null; }
is "first review: all that are needed" "$(plan)" '{"run":["results","rules"],"kept":[]}'
says "$docs" success '' results
is "a retry asks only those without an answer" "$(plan | jq -c .run)" '["rules"]'
says "$docs" success someone 'results rules'
is "a status written by somebody else counts for nothing" "$(plan | jq -c .run)" '["results","rules"]'
export HEAD=$new
g checkout -q -b fix "$screen"; put docs/GUIDE.md c; export HEAD=$(save)
all=$(pick "$base" "$HEAD" | jq -r 'join(" ")')
says "$screen" success '' "$all"
is "after a fix of documents: the others keep their approval" "$(plan | jq -c .run)" '["results","rules"]'
says "$screen" failure '' "$all"
is "after changes requested: asked again, even if its files didn't move" "$(plan | jq -c '.kept')" '[]'
says "$screen" success '' "$all"; put apps/web/src/components/Row.tsx '<b className="y">'; export HEAD=$(save)
is "its own files moved: asked again" "$(plan | jq -c '.run | index("screens") != null')" true
is "nothing of its subject moved: kept" "$(plan | jq -c '[.kept[].key] | index("database") != null')" true
rm -f "$tmp"/statuses/*
g checkout -q -b byword "$base"; put apps/web/src/lib/zoom.ts 'const d = expiryDate(x)'; word=$(save)
put apps/web/src/lib/zoom.ts 'touched(true)'; export HEAD=$(save)
says "$word" success '' food-safety
is "a file it was given for a word moved on another line: asked again" "$(plan | jq -c '.run | index("food-safety") != null')" true
put docs/GUIDE.md d; export HEAD=$(save)
says "$HEAD" success '' food-safety; put docs/GUIDE.md e; export HEAD=$(save)
is "that file didn't move: kept" "$(plan | jq -c '[.kept[].key] | index("food-safety") != null')" true
rm -f "$tmp"/statuses/*
printf 'a\ntouched(true)\n' > "$repo/apps/web/src/lib/zoom.ts"; export HEAD=$(save)
is "the word is gone and it never spoke: not asked" "$(plan | jq -c '.run | index("food-safety")')" null
says "$word" failure '' food-safety
is "it had asked for changes: asked again, though the word is gone" "$(plan | jq -c '.run | index("food-safety") != null')" true
says "$HEAD" error '' food-safety
is "asked again until it answers" "$(plan | jq -c '.run | index("food-safety") != null')" true
says "$HEAD" success '' food-safety
is "it said yes: done" "$(plan | jq -c '.run | index("food-safety")')" null
for i in $(seq 700); do put "newthing/a-folder-with-quite-a-long-name/file-number-$i.ts" a; done; many=$(save)
says "$many" success '' "$(jq -r '[.[].key] | join(" ")' "$here/reviewers.json")"; put docs/GUIDE.md f; export HEAD=$(save)
is "a second push to a very large change still gets its plan" "$(plan | jq '.run + .kept | length')" "$(jq length "$here/reviewers.json")"
rm -f "$tmp"/statuses/*

# --- The verdict ---
export HEAD=abc1234567 PLAN='{"run":["texts","results"],"kept":[]}'
answers=$tmp/answers; mkdir -p "$answers"
finding() { jq -nc --argjson b "$1" '[{blocking: $b, file: "a.ts", line: 1, problem: "P", evidence: "E", cause: "C", fix: "F"}]'; }
answer() { jq -nc --arg v "$2" --argjson f "${3:-[]}" '{verdict: $v, findings: $f, summary: "S", checklist: {one: "x"}, tried: [], files: [], context: [], lessons: ["L"], not_checked: "n"}' > "$answers/$1.json"; }
verdict() { rm -f "$tmp/sent" "$tmp/body"; bash "$here/verdict.sh" "$answers" > /dev/null 2>&1 && code=0 || code=$?; final=$(grep 'Claude approval' "$tmp/sent" | tail -1 | xargs || true); }

answer texts approve; answer results approve; verdict
is "all approve" "$final" "success Claude approval"
is "each one has its own status" "$(grep -c 'success Claude review /' "$tmp/sent")" 2
is "lessons carry their reviewer" "$(grep -c '^- \*\*Lesson (texts):\*\* L' "$tmp/body")" 1
answer texts approve "$(finding false)"; verdict
is "a point that isn't blocking doesn't stop it" "$final" "success Claude approval"
answer texts request_changes "$(finding true)"; verdict
is "one asks for changes" "$final" "failure Claude approval"
is "the others keep theirs" "$(grep -c 'success Claude review / results' "$tmp/sent")" 1
answer texts approve "$(finding true)"; verdict
is "a blocking finding never goes with an approval" "$final" "failure Claude approval"
answer texts request_changes; verdict
is "changes requested without a finding: not approved" "$final" "failure Claude approval"
touch "$tmp/no-review"; answer texts request_changes "$(finding true)"; verdict; rm "$tmp/no-review"
is "a review that can't be posted: nothing final, asked again" "$final$code" "1"
answer texts approve; rm "$answers/texts.json"; verdict
is "one gives no answer" "$final" "error Claude approval"
is "what the other said is kept for the next try" "$(grep -c 'success Claude review / results' "$tmp/sent")" 1
for broken in '' 'not json' '[]' '"approve"' '{"verdict":"approve"}' '{"verdict":"yes","findings":[]}' '{"verdict":"approve","findings":[{}]}'; do
  printf '%s' "$broken" > "$answers/texts.json"; verdict
  is "an answer that is '$broken'" "$([ "$final" = "success Claude approval" ] && echo approved || echo no)" no
done
rm "$answers"/*; verdict
is "nobody answers" "$final" "error Claude approval"
for broken in '' null '{}' '{"run":[],"kept":[]}'; do PLAN=$broken verdict; is "the plan is '$broken'" "$final" "error Claude approval"; done
PLAN='{"run":[],"kept":[{"key":"texts","commit":"def4567890"}]}' verdict
is "all kept from an earlier commit" "$final" "success Claude approval"
is "and written on this one" "$(grep -c 'success Claude review / texts' "$tmp/sent")" 1
answer texts approve; answer results approve
jq --arg long "$(head -c 90000 /dev/zero | tr '\0' x)" '.checklist.one = $long' "$answers/texts.json" > "$tmp/long" && mv "$tmp/long" "$answers/texts.json"; verdict
is "a very long review still fits, and its folded part is closed" "$([ "$(wc -m < "$tmp/body")" -lt 65000 ] && tail -1 "$tmp/body")" "</details>"
is "it says that it was cut" "$(grep -c 'The rest was cut' "$tmp/body")" 1
is "what nobody could check is said before the folded part" "$(sed '/^<details>/,$d' "$tmp/body" | grep -c '^- \*\*Texts.*:\*\* n$')" 1

# --- One reviewer's answer ---
printf '%s\n' '#!/usr/bin/env bash' 'cat "$FAKE/claude-says"' > "$tmp/bin/claude"; chmod +x "$tmp/bin/claude"
said() { jq -n --arg read "$1" '{is_error: false, num_turns: 3, duration_ms: 60000, total_cost_usd: 0.456, usage: {input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 50000, output_tokens: 4000}, structured_output: {verdict: "approve", findings: [], files: [{file: "a.ts", read: $read}]}}' > "$tmp/claude-says"; }
work=$tmp/work; mkdir -p "$work"; echo a.ts > "$work/yours.txt"
review() { bash "$here/review.sh" "$work" security 2> "$tmp/used"; }
said whole
is "its answer comes out" "$(review | jq -r .verdict)" approve
is "what it used: new and read again apart" "$(cat "$tmp/used")" 'Security and privacy: 3 steps, 1 min, new 3k, again 50k, wrote 4k, worth $0.46'
said "not read"
is "an approval with a file not read is refused" "$(review || echo refused)" refused

# --- Asked again every hour ---
pr() { jq -nc --argjson n "$1" --arg sha "$2" --argjson ago "${3:-90}" --arg state "${4:-open}" '{number: $n, state: $state, draft: false, updated_at: (now - $ago * 60 | floor | todate), head: {sha: $sha, repo: {full_name: "o/r"}}}'; }
pulls() { printf '%s\n' "$@" | jq -sc . ; }
pulls "$(pr 1 abc)" > "$tmp/pulls"
mark() { jq -n --arg s "$1" --argjson ago "$2" '[{context: "Claude approval", state: $s, created_at: (now - $ago * 60 | floor | todate), target_url: "https://github.com/o/r/actions/runs/7"}]' > "$tmp/statuses/${3:-abc}"; }
export AGAIN_WAIT=0 AGAIN_POLL=0
again() { rm -f "$tmp/sent"; echo "$1" > "$tmp/run"; bash "$here/again.sh" > /dev/null; [ ! -e "$tmp/sent" ] || xargs < "$tmp/sent"; }
mark success 90; is "approved: left alone" "$(again completed)" ""
mark failure 90; is "changes requested: left alone" "$(again completed)" ""
mark error 5; is "no answer: asked again" "$(again completed)" "asked 1"
mark pending 90; is "still reading after 90 minutes: left alone" "$(again in_progress)" ""
mark pending 90; is "stopped without a word: asked again" "$(again completed)" "asked 1"
rm "$tmp/statuses/abc"; is "nobody ever asked: asked" "$(again completed)" "asked 1"
pulls "$(pr 1 abc 2)" > "$tmp/pulls"; is "just pushed, its review is about to be asked: left alone" "$(again completed)" ""
mark error 90; is "no answer, but just reopened: left alone too" "$(again completed)" ""
# One at a time, oldest first, and none after a review that got no answer.
two() { rm -f "$tmp"/answer.* "$tmp/meanwhile"; pulls "$(pr 5 def)" "$(pr 1 abc)" > "$tmp/pulls"; mark error 90 abc; mark error 90 def; answer answer.def success; }
answer() { jq -n --arg s "$2" '[{context: "Claude approval", state: $s, created_at: (now | floor | todate), target_url: "https://github.com/o/r/actions/runs/8"}]' > "$tmp/$1"; }
two; answer answer.abc success; is "two waiting, the first answered: both asked, the oldest first" "$(again completed)" "asked 1 asked 5"
two; answer answer.abc error; is "the first got no answer: the other waits for the next hour" "$(again completed)" "asked 1"
two; is "no answer in time: the other waits too" "$(again completed)" "asked 1"
two; answer late-answer success; : > "$tmp/late"; is "the answer comes later: the old mark is not taken for it" "$(AGAIN_WAIT=20 again completed)" "asked 1 asked 5"
two; jq -s '.[0] + [range(8) as $i | .[1][0]]' "$tmp/statuses/abc" <(mark pending 200 x; cat "$tmp/statuses/x") > "$tmp/u" && mv "$tmp/u" "$tmp/statuses/abc"
is "the first failed 8 times: it holds the other back no longer" "$(again completed)" "asked 5"
# The list gets old while the first one is read.
two; answer answer.abc success; pulls "$(pr 1 abc)" "$(pr 5 new 1)" > "$tmp/meanwhile"
is "the second was pushed to meanwhile: its own review is not cut short" "$(again completed)" "asked 1"
two; answer answer.abc success; pulls "$(pr 1 abc)" "$(pr 5 def 1 closed)" > "$tmp/meanwhile"
is "the second was closed meanwhile: not asked" "$(again completed)" "asked 1"
two; pulls "$(pr 1 new 1)" "$(pr 5 def)" > "$tmp/meanwhile"
is "the one being read was pushed to: on to the next one" "$(AGAIN_WAIT=20 again completed)" "asked 1 asked 5"
two; pulls "$(pr 1 abc 1 closed)" "$(pr 5 def)" > "$tmp/meanwhile"
is "or merged" "$(AGAIN_WAIT=20 again completed)" "asked 1 asked 5"
rm -f "$tmp"/answer.* "$tmp"/statuses/*

[ "$bad" = 0 ] && echo "All good"
exit "$bad"
