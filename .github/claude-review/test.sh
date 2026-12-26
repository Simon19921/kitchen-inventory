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
  *"/statuses/"*) for a in "$@"; do case $a in state=* | context=*) printf '%s ' "${a#*=}" ;; esac; done >> "$FAKE/sent"; echo >> "$FAKE/sent"
    for a in "$@"; do case $a in state=* | context=* | description=*) printf '%s ' "${a#*=}" ;; esac; done | sed 's/ $//' >> "$FAKE/described"; echo >> "$FAKE/described" ;;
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
full() { case $1 in success) echo Approved ;; failure) echo "Changes requested, every file read" ;; esac; } # the words of verdict.sh, tested below
says() { jq -n --arg by "${3:-github-actions[bot]}" --arg state "$2" --arg description "${5-$(full "$2")}" '$ARGS.positional | map({context: "Claude review / \(.)", state: $state, description: $description, creator: {login: $by}})' --args $4 > "$tmp/statuses/$1"; }
plan() { bash "$here/plan.sh" "$repo" 2> /dev/null; }
is "first review: all that are needed" "$(plan)" '{"run":["results","rules"],"kept":[],"since":{}}'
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
is "a second look starts from its last answer" "$(plan | jq -r .since.results)" "$screen"
is "and none for one that is kept" "$(plan | jq -c '.since | has("database")')" false
says "$screen" error '' "$all"
is "no answer is not a last answer" "$(plan | jq -c .since)" '{}'
says "$screen" failure '' "$all" "Changes requested, files left unread"
is "nor is a no with files left unread" "$(plan | jq -c .since)" '{}'
says "$screen" failure '' "$all"
is "a no after reading everything is one" "$(plan | jq -r .since.results)" "$screen"
says "$(git -C "$repo" rev-parse HEAD~1)" success '' "$all" "Approved on ${screen:0:7}, nothing of its subject changed since"
is "an approval only carried over isn't: the one it comes from is" "$(plan | jq -r .since.screens)" "$screen"
says "$HEAD" failure '' "$all"
is "asked again on the same commit: starts from its answer there" "$(plan | jq -r .since.results)" "$HEAD"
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
verdict() { rm -f "$tmp/sent" "$tmp/body" "$tmp/described"; bash "$here/verdict.sh" "$answers" > /dev/null 2>&1 && code=0 || code=$?; final=$(grep 'Claude approval' "$tmp/sent" | tail -1 | xargs || true); }

answer texts approve; answer results approve; verdict
is "all approve" "$final" "success Claude approval"
is "each one has its own status" "$(grep -c 'success Claude review /' "$tmp/sent")" 2
is "lessons carry their reviewer" "$(grep -c '^- \*\*Lesson (texts):\*\* L' "$tmp/body")" 1
answer texts approve "$(finding false)"; verdict
is "a point that isn't blocking doesn't stop it" "$final" "success Claude approval"
answer texts request_changes "$(finding true)"; verdict
is "one asks for changes" "$final" "failure Claude approval"
is "nothing says that it read every file: said so" "$(grep -c 'Claude review / texts Changes requested, files left unread' "$tmp/described")" 1
jq '.unread = ["a.ts"]' "$answers/texts.json" > "$tmp/u" && mv "$tmp/u" "$answers/texts.json"; verdict
is "a no with a file left unread: said so" "$(grep -c "Claude review / texts Changes requested, files left unread" "$tmp/described")" 1
jq '.unread = []' "$answers/texts.json" > "$tmp/u" && mv "$tmp/u" "$answers/texts.json"; verdict
is "a no after reading everything, in the words that plan.sh knows" "$(grep -cx "failure Claude review / texts $(full failure)" "$tmp/described")" 1
is "a yes too" "$(grep -cx "success Claude review / results $(full success)" "$tmp/described")" 1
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
is "and written on this one, in words that plan.sh doesn't take for a reading" "$(grep -cx 'success Claude review / texts Approved on def4567, nothing of its subject changed since' "$tmp/described")" 1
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
jq '.structured_output.verdict = "request_changes"' "$tmp/claude-says" > "$tmp/u" && mv "$tmp/u" "$tmp/claude-says"
is "a no with a file not read comes out, and says which" "$(review | jq -c .unread)" '["a.ts"]'
said "read in my last answer"
is "read in its last answer, without one: refused" "$(review || echo refused)" refused
echo b.ts > "$work/before.txt"
is "read in its last answer, but changed since or not given then: refused" "$(review || echo refused)" refused
echo a.ts > "$work/before.txt"
is "read in its last answer, and unchanged: accepted" "$(review | jq -c .unread)" '[]'

# --- What a second look is given ---
g checkout -q main; put apps/web/src/lib/zoom.ts one; put package-lock.json '      "version": "1.0.0",'; onmain=$(save)
git -C "$repo" remote get-url origin > /dev/null 2>&1 || git -C "$repo" remote add origin "$repo"
g checkout -q -b second; put apps/web/src/lib/zoom.ts two; put supabase/migrations/9.sql 'create table z()'; put 'apps/web/src/lib/a"b.ts' q; put apps/web/src/components/Row.tsx '<i className="z">'; then=$(save)
look() { # <since>: gathers for the reviewer that sees everything
  rm -rf "$tmp/look"; git -C "$repo" worktree prune; HEAD=$(git -C "$repo" rev-parse HEAD) SINCE=$1 bash "$here/gather.sh" "$repo" "$tmp/look" "${2:-results}" > /dev/null 2>&1 || touch "$tmp/look/since-FAILED"
}
put CLAUDE.md r; ruled=$(save)
look ""; is "a first look has no last answer" "$(ls "$tmp/look" | grep -E 'since|before' || true)" ""
g rm -q supabase/migrations/9.sql; g checkout -q main -- apps/web/src/lib/zoom.ts; put 'apps/web/src/lib/a"b.ts' q2; save > /dev/null; look "$ruled"
is "a file taken out of the change is shown" "$(grep -c '^-create table z()' "$tmp/look/since.diff")" 1
is "and one put back as on main" "$(grep -c '^-two' "$tmp/look/since.diff")" 1
is "and one with a quote in its name" "$(grep -c '^+q2' "$tmp/look/since.diff")" 1
is "only what didn't move counts as read then" "$(xargs < "$tmp/look/before.txt")" "CLAUDE.md apps/web/src/components/Row.tsx"
here_now=$(git -C "$repo" rev-parse HEAD); put package-lock.json '      "version": "2.0.0",'; save > /dev/null; look "$here_now"
is "a change of the lock file alone is shown" "$(grep -c '^+.*2.0.0' "$tmp/look/since-packages.txt")$(grep -c '^- package-lock.json' "$tmp/look/since.txt")$(grep -c 'since-packages.txt' "$tmp/look/since.txt")" 111
here_now=$(git -C "$repo" rev-parse HEAD); g checkout -q main; put docs/OTHER.md m; save > /dev/null; g checkout -q second; g merge -q --no-edit main; look "$here_now"
is "what main brought is not taken for the change, but said" "$(wc -c < "$tmp/look/since.diff" | xargs)$(grep -c OTHER "$tmp/look/since.txt")$(grep -c 'main was merged' "$tmp/look/since.txt")" 001
here_now=$(git -C "$repo" rev-parse HEAD); look "$here_now"
is "asked again on the same commit: nothing changed, all of it read then" "$(wc -c < "$tmp/look/since.diff" | xargs) $(diff "$tmp/look/before.txt" "$tmp/look/yours.txt" && echo same)" "0 same"
look "$here_now" database
is "one whose subject is gone was given every file" "$(diff "$tmp/look/before.txt" "$tmp/look/names.txt" && echo same)" same
look "$onmain"; g checkout -q --detach "$here_now"; put docs/X.md x; lost=$(save); g checkout -q second; look "$lost"
is "a rewritten history: everything again" "$(ls "$tmp/look" | grep -E 'since|before' || true)" ""
g checkout -q -b narrow main; put supabase/migrations/8.sql a; put CLAUDE.md r; narrow=$(save); put newplace/a.ts n; save > /dev/null; look "$narrow" database
is "given more files than then: only what it was given then counts as read" "$(xargs < "$tmp/look/before.txt") of $(xargs < "$tmp/look/yours.txt")" "supabase/migrations/8.sql of CLAUDE.md newplace/a.ts supabase/migrations/8.sql"
g checkout -q main; put supabase/migrations/8.sql 'the check of main'; save > /dev/null; g checkout -q narrow; g merge -q -s ours --no-edit main; look "$narrow" database
is "main changed a file too and the merge kept the branch's: to read again, and said" "$(grep -c 8.sql "$tmp/look/before.txt")$(grep -c 'main changed it too.*8.sql' "$tmp/look/since.txt")" 01
# As on GitHub: the list was changed on a branch before that answer, and merged after it.
g checkout -q -b list main; put .github/claude-review/reviewers.json new; g add -A; GIT_COMMITTER_DATE='2001-01-01T00:00:00Z' save > /dev/null
g checkout -q main; GIT_COMMITTER_DATE='2099-01-01T00:00:00Z' g merge -q --no-ff --no-edit list; g checkout -q second; look "$here_now"
is "main now gives other files to the reviewers: everything again" "$(ls "$tmp/look" | grep -E 'since|before' || true)" ""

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
