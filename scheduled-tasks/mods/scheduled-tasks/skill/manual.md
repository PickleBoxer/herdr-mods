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
2. Get the work, the time and the folder from the request, and settle the rest as "Ask little" says.
3. Write the file with your file tools, not with a shell command. A hook that checks shell commands can stop on the text of a prompt or `deny`.
4. Run `agent-schedule check <name>`, and fix the file until it prints `ok`. If Claude does not trust the folder, the user has to start `claude` there once and accept. Do not edit `~/.claude.json`.
5. Get the task's `hash` from `agent-schedule list --json`.
6. Show the user the whole file, and say in plain words when it runs, what it may do, what it may not do and what you chose for them. Say that it is paused. Then ask with `AskUserQuestion` whether to enable it. Name the task, its time, its folder and its permissions in the question, because the dialog can hide the text above it. Offer **Enable**, **Keep paused** and **Change something**. Only **Enable** is a yes. A closed or unanswered dialog is not.
7. After a yes, run `agent-schedule enable <name> <hash>` with the hash from step 5. If it says that the file changed, start again at step 4.

If the user does not say yes, leave the task paused. They can also resume it in Herdr's Scheduled tasks panel.

## Ask little

Most tasks need one dialog before the file, or none, and the one in step 6.

- Ask with the `AskUserQuestion` tool, and put everything that is open in one call. Without that tool, ask the same in one short message.
- Don't ask for what the request says, or for what you can look up, such as a skill's name or a repo's folder.
- Give each question two to four real choices that fit this task, with the one you recommend first. The dialog adds a field for another answer by itself, so don't offer "Other".

Ask only about these, in this order, and only when they are open. A request that says nothing gets the first three:

| Question | Ask when |
|---|---|
| What should the task do? | The request doesn't say. Offer starting points that work here as they are: the user's own skills, from `agent-schedule skills <folder>`, and work with the tools you have, such as "Pull requests that wait for my review". Each has a short description. Say that they can type their own |
| How often should it run? | The request doesn't say. Offer "Every weekday", "Every day", "Just once", described as "Tomorrow, or type another date", and "Only when I start it". Say that they can type other days, or "every hour" |
| What time should it run? | The request has no time. Offer 07:00, 08:00, 12:00 and 20:00, or times that fit the work better. Say that they can type an exact time. Ignore the answer for a task that runs every hour or only when they start it |
| Which folder? | The work is about a project, and neither the request nor the current folder says which one |
| May it change things? | The work could send, publish, push or delete something, and the request doesn't clearly say so. Recommend the choice that only reads |

The dialog holds four questions. When all five are open, leave out the folder, use the current one and say so in step 6. Ask again only when an answer can't be used, such as "once a month", which the format cannot say.

Choose the rest yourself, and say in step 6 what you chose: the name from the work, the current folder, and permissions, model and `deny` as in "Choose well". Leave out `check` and `max_late`, unless the request needs them.

## Change a task

Edit the file, then do steps 4 to 7. An enabled task keeps `enabled: true`, but its runs are skipped until step 7. Tell the user that. For a paused task, ask in step 6 only if they want to enable it. Ask nothing before the edit when the change is clear.

To pause a task, run `agent-schedule disable <name>`. This also approves other changes in its file.

To rename a task, run `agent-schedule rename <name> <new name>`. Its past runs move with it. Do not rename the file yourself.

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
| `schedule` | `daily 08:00`, `weekdays 08:00`, `mon,thu 08:00`, `hourly :15`, `once 2027-01-05 08:00` or `manual`, in this Mac's time zone. `manual` runs only when the user starts it |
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
- **Once:** get today's date with `date`, and write the full date. `enable` refuses a time that has passed. After its run, the task stays in the list, and the user can delete it.
- **Other schedules:** for a time that the format cannot say, such as once a month, tell the user. Do not pick another time silently.
