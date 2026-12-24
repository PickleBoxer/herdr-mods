#!/usr/bin/env bash
# PostToolUse hook (Edit, Write, Bash): label this Herdr terminal with the folder of the task whose todo.md the tool just
# changed, so the Tasks panel shows this agent on it. Does nothing outside a Herdr terminal. Needs jq and git.
# Agents also read other tasks' files, so naming a task isn't enough: its todo.md must have changed during the call.
#
# Install: copy this file to ~/.claude/hooks/ and add this to ~/.claude/settings.json. If you already have a
# PostToolUse list, add only the object with "matcher" to it.
#
#   { "hooks": { "PostToolUse": [
#     { "matcher": "Edit|Write|Bash",
#       "hooks": [{ "type": "command", "command": "$HOME/.claude/hooks/herdr-task.sh" }] }
#   ] } }

[ -n "$HC_TERMINAL_ID" ] || exit 0
input="$(cat)"
[[ "$input" == *.agents/tasks/* ]] || exit 0

cwd="$(jq -r '.cwd // "."' <<<"$input")"

# The task folders the tool's input names, one per line. Its output doesn't count, because it can list every task.
folders() {
    local file slugs root tree slug
    file="$(jq -r '.tool_input.file_path // empty' <<<"$input" 2>/dev/null)"
    if [ -n "$file" ]; then
        [[ "$file" =~ ^(.*/\.agents/tasks/[^/]+)/ ]] && (cd "${BASH_REMATCH[1]}" 2>/dev/null && pwd -P)
        return
    fi
    slugs="$(jq -r '.tool_input.command // empty' <<<"$input" 2>/dev/null |
        grep -oE '\.agents/tasks/[[:alnum:]][[:alnum:]._-]*' | sed 's|.*/||' | sort -u)"
    [ -n "$slugs" ] || return
    root="$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null)" || return
    # A command can change to another worktree first. The agent's own comes last, so it wins when both changed.
    { git -C "$cwd" worktree list --porcelain | sed -n 's/^worktree //p' | grep -vxF "$root"; echo "$root"; } |
        while IFS= read -r tree; do
            for slug in $slugs; do echo "$tree/.agents/tasks/$slug"; done
        done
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

# The full folder, because worktrees can have tasks with the same name.
[ -n "$task" ] && hc label "$HC_TERMINAL_ID" "task=$task" >/dev/null 2>&1
exit 0
