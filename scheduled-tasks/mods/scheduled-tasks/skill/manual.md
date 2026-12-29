# Schedule a task

A task is a file: `~/.config/agent-schedule/tasks/<name>.md`. At its time, launchd runs a script that starts Claude in the task's folder. Nobody watches the run.

The script is not on `PATH`. Below, `agent-schedule` stands for its full path:

```sh
~/.config/herdr-app/mods/scheduled-tasks/bin/agent-schedule
```

## Rules

- Write a new task with `enabled: false`.
- Never run `enable`, `start`, `run` or `sync`, and never write `enabled: true`, before the user has seen the finished task and said yes to it. The first request to schedule something is not that yes.
- Never run `sync` for one task. It approves the changes in all task files. `enable` approves only one.
- Do not replace a file that exists, unless the user asked to change that task.

## Create a task

1. Run `agent-schedule list` to see which names are taken.
2. Get the folder, the time and the work from the request. Ask only for what is missing and cannot be guessed safely.
3. Write the file with your file tools, not with a shell command. A hook that checks shell commands can stop on the text of a prompt or `deny`.
4. Run `agent-schedule check <name>`, and fix the file until it prints `ok`. If Claude does not trust the folder, the user has to start `claude` there once and accept. Do not edit `~/.claude.json`.
5. Get the task's `hash` from `agent-schedule list --json`.
6. Show the user the whole file, and say in plain words when it runs, what it may do and what it may not do. Say that it is paused, and ask whether to enable it.
7. After a yes, run `agent-schedule enable <name> <hash>` with the hash from step 5. If it says that the file changed, start again at step 4.

If the user does not say yes, leave the task paused. They can also resume it in Herdr's Scheduled tasks panel.

## Change a task

Edit the file, then do steps 4 to 7. An enabled task keeps `enabled: true`, but its runs are skipped until step 7. Tell the user that. For a paused task, ask in step 6 only if they want to enable it.

To pause a task, run `agent-schedule disable <name>`. This also approves other changes in its file.

To delete a task, run `agent-schedule delete <name>`, only when the user asked for it. The file is gone for good, but the past runs stay.

## The file

```markdown
---
folder: ~/code/example
schedule: weekdays 08:00
enabled: false
permissions: auto
model: sonnet
deny: [Edit, Write, mcp__example-write]
check: test ! -e ~/.holiday
max_late: 3h
---
List the pull requests in this repo that wait for my review, oldest first.
Do not change files, and do not write to GitHub.
```

The name is 1 to 32 of `a-z 0-9 - _`. Only `folder` and `schedule` are needed.

| Field | Values |
|---|---|
| `folder` | A full path, or one that starts with `~/` |
| `schedule` | `daily 08:00`, `weekdays 08:00`, `mon,thu 08:00`, `hourly :15` or `manual`, in this Mac's time zone. `manual` runs only when the user starts it |
| `enabled` | `true` or `false` |
| `permissions` | Claude's permission mode: `auto`, `acceptEdits` or `manual`. Without it, Claude's own settings apply |
| `model` | A name for Claude's `--model`, such as `opus` or `sonnet`. Without it, Claude's own settings apply. The name is not checked, so a wrong one fails only when the task runs |
| `deny` | Tools the task cannot use, as in Claude's `--disallowedTools` |
| `check` | A shell command that runs first, in the folder. Claude starts only if it exits with 0 within 60 seconds |
| `max_late` | `30m` or `3h`. A run that would start later than this, for example after sleep, is skipped |

This is not full YAML: one line for each field, no comments, and no value that starts with a quote.

## Choose well

- **Prompt:** it starts a new conversation that knows nothing about this one. Give it everything it needs, or call a skill, such as `/example`. Say what the result is and where it goes.
- **Permissions:** use `auto` for a task that must finish alone. With `manual`, it stops at the first question until the user answers.
- **Model:** leave it out unless the user asks for one.
- **Deny:** a prompt that says "read only" does not stop a tool. Deny the write tools that the task does not need, with their exact names. Denying `Edit` and `Write` does not stop shell commands.
- **Other schedules:** for a time that the format cannot say, such as once a month, tell the user. Do not pick another time silently.
