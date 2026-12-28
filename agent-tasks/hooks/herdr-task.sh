#!/usr/bin/env bash
# Labels this Herdr terminal with the folder of the task that Claude Code works on, and with the task's Linear issue, so
# the panels show this agent on them. Does nothing outside a Herdr terminal. Needs jq and git. Runs after Edit, Write and
# Bash: the task is the one whose todo.md the tool just changed. Naming a task isn't enough, because agents also read
# other tasks' files.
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

# The Linear key in the "Source:" of the todo.md $1, as sourceKey in shared/task-files.js finds it.
issue_key() {
    local source url="" key=""
    source="$(grep -im1 '^Source:' "$1" | sed 's/^[^:]*:[[:space:]]*//')"
    [[ "$source" =~ [Hh][Tt][Tt][Pp][Ss]?://[^[:space:]\)\>]+ ]] && url="${BASH_REMATCH[0]}"
    # Another tracker's keys can look the same.
    [[ -z "$url" || "$url" =~ ^[Hh][Tt][Tt][Pp][Ss]?://[Ll][Ii][Nn][Ee][Aa][Rr]\.[Aa][Pp][Pp]/ ]] || return
    if [[ "$url" =~ /issue/([A-Za-z][A-Za-z0-9]*-[0-9]+) ]]; then key="${BASH_REMATCH[1]}"
    elif [[ "$(sed 's/^[[*`]*//' <<<"$source")" =~ ^([A-Za-z][A-Za-z0-9]*-[0-9]+)([^A-Za-z0-9_]|$) ]]; then key="${BASH_REMATCH[1]}"; fi
    tr '[:lower:]' '[:upper:]' <<<"$key"
}

# Labels the terminal with the task folder $1. The full folder, because worktrees can have tasks with the same name.
label() {
    local before key labels=("task=$1")
    before="$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null | jq -r '.labels.task // empty' 2>/dev/null)"
    key="$(issue_key "$1/todo.md")"
    [ -n "$key" ] && labels+=("issue=$key")
    # Without a task before, a panel can be setting its labels right now, so leave those.
    if [ -n "$before" ] && [ "${before%/}" != "$1" ]; then
        [ -n "$key" ] || labels+=("issue=")
        labels+=("pull=")
    fi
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
