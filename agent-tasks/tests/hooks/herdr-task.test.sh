#!/usr/bin/env bash
# Run: agent-tasks/tests/hooks/herdr-task.test.sh
# Uses a stand-in hc that prints its arguments to a file, so no real terminal is labelled.

hook="$(cd "$(dirname "$0")/../../hooks" && pwd)/herdr-task.sh"
base="$(mktemp -d)"
trap 'rm -rf "$base"' EXIT
mkdir -p "$base/bin" "$base/repo/src"
printf '#!/bin/sh\necho "$@" >> "%s/calls"\n' "$base" >"$base/bin/hc"
chmod +x "$base/bin/hc"
git -C "$base/repo" init -q
failed=0

# task <slug> <seconds ago>
task() {
    mkdir -p "$base/repo/.agents/tasks/$1"
    echo "# $1" >"$base/repo/.agents/tasks/$1/todo.md"
    perl -e 'utime time - $ARGV[0], time - $ARGV[0], $ARGV[1]' "$2" "$base/repo/.agents/tasks/$1/todo.md"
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
check "an edited todo.md" "label t7 task=mine" "{\"file_path\":\"$base/repo/.agents/tasks/mine/todo.md\"}"
check "a shell command that changed it" "label t7 task=mine" '{"command":"sed -i s/a/b/ .agents/tasks/mine/todo.md"}'
check "one read, one changed" "label t7 task=mine" '{"command":"cat .agents/tasks/old/todo.md; echo x >> .agents/tasks/mine/todo.md"}'
check "changed at the start of a long command" "label t7 task=old" '{"command":"echo x >> .agents/tasks/old/todo.md; npm test"}' 61000
check "only read" "" '{"command":"cat .agents/tasks/old/todo.md"}'
check "a glob names no task" "" '{"command":"cat .agents/tasks/*/todo.md"}'
check "a task only in the output" "" '{"command":"git status"}'
check "a missing task" "" '{"command":"ls .agents/tasks/gone"}'
check "outside Herdr" "" '{"command":"echo x >> .agents/tasks/mine/todo.md"}' 100 ""
exit $failed
