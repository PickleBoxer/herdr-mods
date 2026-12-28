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

# Settings from an older version still run the hook on messages.
: >"$base/calls"
jq -n --arg cwd "$base/repo/src" '{hook_event_name: "UserPromptSubmit", cwd: $cwd, prompt: "do .agents/tasks/mine/todo.md"}' |
    HC_TERMINAL_ID=t7 PATH="$base/bin:$PATH" "$hook"
if [ -s "$base/calls" ]; then echo "FAIL  a message sets no label: got '$(cat "$base/calls")'"; failed=1; else echo "ok    a message sets no label"; fi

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

exit $failed
