#!/usr/bin/env bash
# Uses a stand-in hc that prints its arguments to a file, so no real terminal is labelled. Its get prints $base/terminal.

hook="$(cd "$(dirname "$0")/../../hooks" && pwd)/herdr-task.sh"
base="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -rf "$base"' EXIT
mkdir -p "$base/bin" "$base/repo/src"
printf '#!/bin/sh\n[ "$1" = get ] && exec cat "%s/terminal"\necho "$@" >> "%s/calls"\n' "$base" "$base" >"$base/bin/hc"
echo '{"labels":{}}' >"$base/terminal"
chmod +x "$base/bin/hc"
git -C "$base/repo" init -q
git -C "$base/repo" -c user.name=t -c user.email=t@t -c commit.gpgsign=false commit -q --allow-empty -m x
git -C "$base/repo" worktree add -q -b tree "$base/my tree"
git init -q "$base/else"
failed=0

# task <slug> <seconds ago> [checkout] [source]
task() {
    local dir="$base/${3:-repo}/.agents/tasks/$1"
    mkdir -p "$dir"
    printf '# %s\n\n%s\n' "$1" "${4:+Source: $4}" >"$dir/todo.md"
    perl -e 'utime time - $ARGV[0], time - $ARGV[0], $ARGV[1]' "$2" "$dir/todo.md"
}

# check <name> <expected hc call> <tool_input JSON> [duration_ms] [terminal]
check() {
    : >"$base/calls"
    jq -n --arg cwd "$base/repo/src" --argjson input "$3" --argjson ms "${4:-100}" \
        '{cwd: $cwd, tool_input: $input, duration_ms: $ms, tool_response: ".agents/tasks/other/todo.md"}' |
        HC_TERMINAL_ID="${5-t7}" PATH="$base/bin:$PATH" "$hook"
    local status=$? got
    got="$(cat "$base/calls")"
    if [ "$got" = "$2" ] && [ $status = 0 ]; then echo "ok    $1"; else
        echo "FAIL  $1: expected '$2', got '$got' (exit $status)"
        failed=1
    fi
}

task mine 0
task other 0
task old 60
check "an edited todo.md" "label t7 task=$base/repo/.agents/tasks/mine" "{\"file_path\":\"$base/repo/.agents/tasks/mine/todo.md\"}"
check "a shell command that changed it" "label t7 task=$base/repo/.agents/tasks/mine" '{"command":"sed -i s/a/b/ .agents/tasks/mine/todo.md"}'
check "one read, one changed" "label t7 task=$base/repo/.agents/tasks/mine" '{"command":"cat .agents/tasks/old/todo.md; echo x >> .agents/tasks/mine/todo.md"}'
check "changed at the start of a long command" "label t7 task=$base/repo/.agents/tasks/old" '{"command":"echo x >> .agents/tasks/old/todo.md; npm test"}' 61000
check "only read" "" '{"command":"cat .agents/tasks/old/todo.md"}'
check "a glob names no task" "" '{"command":"cat .agents/tasks/*/todo.md"}'
check "a task only in the output" "" '{"command":"git status"}'
check "a missing task" "" '{"command":"ls .agents/tasks/gone"}'
check "outside Herdr" "" '{"command":"echo x >> .agents/tasks/mine/todo.md"}' 100 ""

# The agent's folder stays in repo.
task mine 60
task mine 0 "my tree"
task there 0 "my tree"
task away 0 else
check "a file in another worktree" "label t7 task=$base/my tree/.agents/tasks/there" "{\"file_path\":\"$base/my tree/.agents/tasks/there/todo.md\"}"
check "a command in another worktree, with the same folder name here" "label t7 task=$base/my tree/.agents/tasks/mine" '{"command":"cd \"../my tree\" && echo x >> .agents/tasks/mine/todo.md"}'
check "a file in another repo" "label t7 task=$base/else/.agents/tasks/away" "{\"file_path\":\"$base/else/.agents/tasks/away/todo.md\"}"

# The issue and pull labels.
folder="$base/repo/.agents/tasks/mine"
edit="{\"file_path\":\"$folder/todo.md\"}"
source_is() { task mine 0 repo "$1"; }
before() { jq -n --arg task "$1" '{labels: {task: $task, issue: "u-1", pull: "acme/shop#4"}}' >"$base/terminal"; }

source_is "ENG-12 (https://linear.app/acme/issue/ENG-12)"
check "an issue with its address" "label t7 task=$folder issue=ENG-12" "$edit"
source_is "[the export](https://linear.app/acme/issue/eng-12/order-export)"
check "an issue's address only" "label t7 task=$folder issue=ENG-12" "$edit"
source_is '**`ENG-12`**'
check "an issue's key only" "label t7 task=$folder issue=ENG-12" "$edit"
source_is "SHOP-3 (https://acme.atlassian.net/browse/SHOP-3)"
check "another tracker's issue" "label t7 task=$folder" "$edit"
source_is "a talk with Ana about utf-8"
check "a source without an issue" "label t7 task=$folder" "$edit"
before "$base/repo/.agents/tasks/other"
check "from another task to one without an issue" "label t7 task=$folder issue= pull=" "$edit"
before "$folder"
check "the same task again" "label t7 task=$folder" "$edit"
source_is "ENG-12"
before "$base/repo/.agents/tasks/other"
check "from another task to one with an issue" "label t7 task=$folder issue=ENG-12 pull=" "$edit"
echo "no JSON" >"$base/terminal"
check "when hc can't say the labels" "label t7 task=$folder issue=ENG-12" "$edit"

# says <name> <expected hc call> <message> [folder]
says() {
    : >"$base/calls"
    local printed got
    printed="$(jq -n --arg cwd "${4:-$base/repo/src}" --arg prompt "$3" '{hook_event_name: "UserPromptSubmit", cwd: $cwd, prompt: $prompt}' |
        HC_TERMINAL_ID=t7 PATH="$base/bin:$PATH" "$hook" 2>&1)"
    local status=$?
    got="$(cat "$base/calls")"
    if [ "$got" = "$2" ] && [ -z "$printed" ] && [ $status = 0 ]; then echo "ok    $1"; else
        echo "FAIL  $1: expected '$2', got '$got', printed '$printed' (exit $status)"
        failed=1
    fi
}

echo '{"labels":{}}' >"$base/terminal"
rm -rf "$base/repo/.agents" "$base/my tree/.agents"
task eng-12-order-export 60 repo "ENG-12 (https://linear.app/acme/issue/ENG-12)"
task export 60
task fix-login 60
task fix-login 60 "my tree"
order="label t7 task=$base/repo/.agents/tasks/eng-12-order-export issue=ENG-12"
login="label t7 task=$base/repo/.agents/tasks/fix-login"
says "a message with a task's path" "$order" "implement @.agents/tasks/eng-12-order-export/todo.md"
says "with ./ before the path" "label t7 task=$base/repo/.agents/tasks/export" "implement ./.agents/tasks/export"
says "with the full folder in another worktree" "label t7 task=$base/my tree/.agents/tasks/fix-login" "Fix CI for the task in $base/my tree/.agents/tasks/fix-login/. Go."
says "with the task's name" "$order" $'start this:\nEng-12-order-export.'
says "with the branch" "$order" "continue ana/eng-12-order-export"
says "with the Linear key" "$order" "implement eng-12, please"
says "with the Linear address" "$order" "see https://linear.app/acme/issue/ENG-12/export-orders"
says "a task in two worktrees, from the main one" "$login" "start fix-login"
says "a task in two worktrees, from the other one" "label t7 task=$base/my tree/.agents/tasks/fix-login" "start fix-login" "$base/my tree"
says "a path before a key" "label t7 task=$base/repo/.agents/tasks/export" "do .agents/tasks/export, it is like ENG-12"
says "two tasks" "" "compare fix-login and eng-12-order-export"
says "a one-word name without its path" "" "export the orders"
says "part of a longer name or key" "" "see fix-login-page, ENG-123 and PENG-12"
says "a key that no task has" "" "use utf-8 and ENG-99"
says "a task in another repo" "" "see /else/.agents/tasks/export/"
says "outside a repo" "" "implement ENG-12" "$base"
exit $failed
