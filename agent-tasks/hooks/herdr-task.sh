#!/usr/bin/env bash
# Labels this Herdr terminal with the folder of the task that Claude Code works on, so the panels show this agent on the
# task and its Linear issue. Does nothing outside a Herdr terminal. Needs jq and git. Runs after Edit, Write and Bash: the
# task is the one whose todo.md the tool just changed. Naming a task isn't enough, because agents also read other tasks'
# files.
#
# Install: copy this file to ~/.claude/hooks/ and add this to ~/.claude/settings.json. If you already have a PostToolUse
# list, add only the object inside it.
#
#   { "hooks": { "PostToolUse": [
#     { "matcher": "Edit|Write|Bash",
#       "hooks": [{ "type": "command", "command": "$HOME/.claude/hooks/herdr-task.sh" }] }
#   ] } }

[ -n "$HC_TERMINAL_ID" ] || exit 0
input="$(cat)"
[[ "$input" == *.agents/tasks/* ]] || exit 0

cwd="$(jq -r '.cwd // "."' <<<"$input")"

# The repo's worktrees, one per line. The agent's own comes last, and the last match wins.
trees() {
    local root
    root="$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null)" || return
    git -C "$cwd" worktree list --porcelain | sed -n 's/^worktree //p' | grep -vxF "$root"
    echo "$root"
}

# The task folders the tool's input names, one per line. Its output doesn't count, because it can list every task.
folders() {
    local file slugs tree slug
    file="$(jq -r '.tool_input.file_path // empty' <<<"$input" 2>/dev/null)"
    if [ -n "$file" ]; then
        [[ "$file" =~ ^(.*/\.agents/tasks/[^/]+)/ ]] && (cd "${BASH_REMATCH[1]}" 2>/dev/null && pwd -P)
        return
    fi
    slugs="$(jq -r '.tool_input.command // empty' <<<"$input" 2>/dev/null |
        grep -oE '\.agents/tasks/[[:alnum:]][[:alnum:]._-]*' | sed 's|.*/||' | sort -u)"
    [ -n "$slugs" ] || return
    # A command can change to another worktree first.
    trees | while IFS= read -r tree; do
        for slug in $slugs; do echo "$tree/.agents/tasks/$slug"; done
    done
}

# Labels the terminal with the task folder $1. The full folder, because worktrees can have tasks with the same name.
# After another task it clears the labels that a panel set for that one. Without a task before, a panel can be setting
# its labels right now, so leave those.
label() {
    local before labels=("task=$1")
    before="$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null | jq -r '.labels.task // empty' 2>/dev/null)"
    [ -n "$before" ] && [ "${before%/}" != "$1" ] && labels+=("issue=" "pull=")
    hc label "$HC_TERMINAL_ID" "${labels[@]}" >/dev/null 2>&1
}

# When the call started, with 2 seconds to spare. Without a duration, assume a short call.
took="$(jq -r '(.duration_ms // 3000) / 1000 | ceil' <<<"$input")"
newest=$(($(date +%s) - took - 2))
task=""
while IFS= read -r folder; do
    # GNU stat, then BSD (macOS).
    changed="$(stat -c %Y "$folder/todo.md" 2>/dev/null || stat -f %m "$folder/todo.md" 2>/dev/null)" || continue
    [ "$changed" -ge "$newest" ] && newest="$changed" task="$folder"
done < <(folders)

[ -n "$task" ] && label "$task"
exit 0
