#!/usr/bin/env bash
# PostToolUse hook (Edit, Write, Bash): label this Herdr terminal with the task whose todo.md the tool just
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

# Only the tool's input counts: its output can list every task.
slugs="$(jq -r '.tool_input | .file_path // .command // empty' <<<"$input" 2>/dev/null |
    grep -oE '\.agents/tasks/[[:alnum:]][[:alnum:]._-]*' | sed 's|.*/||' | sort -u)"
[ -n "$slugs" ] || exit 0
root="$(git -C "$(jq -r '.cwd // "."' <<<"$input")" rev-parse --show-toplevel 2>/dev/null)" || exit 0

# When the call started, with 2 seconds to spare. Without a duration, assume a short call.
took="$(jq -r '(.duration_ms // 3000) / 1000 | ceil' <<<"$input")"
newest=$(($(date +%s) - took - 2))
task=""
for slug in $slugs; do
    file="$root/.agents/tasks/$slug/todo.md"
    # GNU stat, then BSD (macOS).
    changed="$(stat -c %Y "$file" 2>/dev/null || stat -f %m "$file" 2>/dev/null)" || continue
    [ "$changed" -ge "$newest" ] && newest="$changed" task="$slug"
done

[ -n "$task" ] && hc label "$HC_TERMINAL_ID" "task=$task" >/dev/null 2>&1
exit 0
