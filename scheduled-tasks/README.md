# Scheduled tasks

Start Claude Code on a schedule, in a folder you choose, in a Herdr terminal that you can open and continue. A task is a Markdown file with a schedule and a prompt. The tasks run with Herdr's window closed, and with Herdr quit.

It has three parts, all in the mod folder:

- **The panel** in Herdr shows the tasks, their next and past runs, and has buttons to add, run, pause, resume, edit and delete them.
- **The `agent-schedule` script** runs the tasks through launchd, macOS's own scheduler. It also works without the panel.
- **The `schedule-task` skill** lets Claude create a task when you ask for one. It is optional.

## Install

You need macOS, Herdr, Claude Code and Node.js 22 or later. Both `hc` and `node` must be on your `PATH`.

1. Copy the mod. If you have an older copy, this replaces its files:

   ```sh
   git clone https://github.com/PickleBoxer/herdr-mods.git
   mkdir -p ~/.config/herdr-app/mods
   cp -R herdr-mods/scheduled-tasks/mods/scheduled-tasks ~/.config/herdr-app/mods/
   ```

2. The script is not on your `PATH`. Add this alias to your shell's profile, for example `~/.zshrc`, and open a new terminal:

   ```sh
   alias agent-schedule=~/.config/herdr-app/mods/scheduled-tasks/bin/agent-schedule
   ```

3. [Open the panel](#open-the-panel), or go on with only the script.

To update, run `git -C herdr-mods pull` and copy the mod again.

### Open the panel

- **In the [`agent-tasks`](../agent-tasks/README.md) layout:** restart Herdr, then click **Scheduled** at the bottom of the sidebar. **Switch between terminals and scheduled tasks** in the command palette does the same, and goes back. For a key, add the command to `global` in `~/.config/herdr-app/keys.json`, for example `"cmd-alt-s": "agent-tasks.scheduled"`.
- **Popup on a key:** add `"cmd-alt-s": "mod.open:scheduled-tasks"` to `global` in `~/.config/herdr-app/keys.json`.
- **Pane:** `herdr-app do pane.split '{"direction":"right","mod":"scheduled-tasks"}'`
- **Layout block:** `{ "id": "scheduled", "type": "block", "content": { "mod": "scheduled-tasks" } }`

### Let Claude create tasks

Copy the skill file:

```sh
mkdir -p ~/.claude/skills/schedule-task
cp ~/.config/herdr-app/mods/scheduled-tasks/skill/SKILL.md ~/.claude/skills/schedule-task/
```

Then click **New task** in the panel and **Set up with Claude**, which opens Claude in a new tab with the skill. Or ask in any conversation, for example: "Every Monday at 9, list the outdated dependencies of ~/code/example." Claude asks in one dialog for what your request leaves open: what the task does, how often it runs and at what time. It writes the task paused, shows it to you, and enables it only after you say yes. That is an instruction and not a lock: an agent with access to your shell could enable a task itself.

The file is short. It tells Claude to run `agent-schedule --skill`, which prints the manual of the installed version.

## Create a task yourself

Click **New task** in the panel, then **Set up manually**, and fill in the [fields](#fields). Or start from one on the **Templates** tab: they only read, and most need the `gh` CLI. **Folder** starts as the one of the space you are in, and its menu has the folders of your other spaces. The task starts paused, and the switch on its page turns on its schedule.

Or write the file:

1. Create `~/.config/agent-schedule/tasks/outdated.md`. The file name is the task's name: 1 to 32 of `a-z 0-9 - _`. The script makes the folder the first time you run it, for example with `agent-schedule list`.

   ```markdown
   ---
   folder: ~/code/example
   schedule: mon 09:00
   permissions: auto
   deny: [Edit, Write]
   ---
   List the outdated dependencies of this project, major updates first.
   Do not change files, and do not install anything.
   ```

2. Check it. Claude must already trust the folder: if it doesn't, start `claude` there once and accept.

   ```sh
   agent-schedule check outdated
   ```

3. Turn on its schedule. You can also click the task in the panel, read what it does, and turn on the switch at the top.

   ```sh
   agent-schedule enable outdated
   ```

4. Try it now, without waiting for Monday:

   ```sh
   agent-schedule start outdated
   ```

A notification tells you when the run finishes, needs you or fails.

### Fields

Only `folder` and `schedule` are needed.

| Field | Values |
|---|---|
| `folder` | A full path, or one that starts with `~/` |
| `schedule` | `daily 08:00`, `weekdays 08:00`, `mon,thu 08:00`, `hourly :15`, `once 2027-01-05 08:00`, or `manual` for a task that runs only when you start it. After its run, a `once` task stays in the list as "Done" |
| `enabled` | `true` or `false`. A task without it is paused |
| `permissions` | Claude's permission mode: `auto`, `acceptEdits` or `manual`. Without it, your own Claude settings apply. `bypassPermissions` is refused, because nobody watches these runs |
| `model` | A name for Claude's `--model`, such as `opus` or `sonnet`. Without it, your own Claude settings apply. The name is not checked, so a wrong one fails only when the task runs |
| `deny` | Tools that the task cannot use, as in Claude's `--disallowedTools` |
| `check` | A shell command that runs first, in the folder. Claude starts only if it exits with 0 within 60 seconds |
| `max_late` | `30m` or `3h`. A run that would start later than this is skipped |

The fields look like YAML, but each is on one line, without comments, and no value starts with a quote. An unknown field or value is an error, so a misspelled `deny` can't give a task more rights.

A prompt that says "read only" does not stop a tool. Put the write tools that the task doesn't need in `deny`. `Edit` and `Write` don't cover shell commands.

### Change a task

Click the task in the panel, then **Edit**, to change it. A new name moves its file, its job and its past runs. **Advanced settings** has `deny`, `check` and `max_late`. An emptied field is removed from the file. **Save** checks the task first and writes nothing when something is wrong. It also approves the file, as described below. **Use a skill** puts a skill at the start of the prompt. The list has your own skills, those of the folder's repo and those of your plugins. You can also edit the file itself.

A file that was changed outside the panel does not run until you approve it: its scheduled runs are skipped. This way, a `git pull` in your task folder can't change what runs on your Mac. To approve one task, run `agent-schedule enable <name>`. To approve all of them, and to remove the jobs of deleted files, run `agent-schedule sync`.

The approval covers the task file, but not a skill that its prompt calls.

## Follow the runs

Click a task in the panel to see its past runs. Click a run to go to its terminal, or to continue its conversation in a new tab when that terminal is gone. A continued conversation has your normal Claude rights, not the task's `permissions` and `deny`.

| Status | Means |
|---|---|
| **Running** | Claude is working |
| **Needs you** | Claude waits for a permission or an answer |
| **Finished** | Claude's turn ended. It does not prove that the result is right |
| **Skipped** | It was paused, changed or too late, its `check` failed, or its last run still works. The reason is under it |
| **Failed** | The task file, Herdr or Claude had an error, or the run was stopped |

Each run starts a new conversation in a new terminal, and closes the terminal of the task's last run. The panel keeps the last 50 runs of each task, but not their output. After Claude cleans up an old conversation, you can no longer open it.

### When the Mac sleeps or is off

- **Asleep:** the task runs once when the Mac wakes. Use `max_late` if that can be too late.
- **Off, or you are logged out:** the run is lost.

## Commands

| Command | Does |
|---|---|
| `list` | Shows every task with its last status |
| `list <name>` | Shows the past runs of a task |
| `check <name>` | Checks a task file without running it |
| `start <name>` | Runs a task now in the background, also a paused one. It ignores `max_late`, but not `check` |
| `run <name>` | The same in this terminal, and waits until Claude is done. It also runs a changed file |
| `enable <name>` | Turns on its schedule, and approves the file as it is now |
| `disable <name>` | Pauses it. This also approves other changes in the file |
| `create <name> <text>` | Adds a paused task, for the panel. It never replaces a file |
| `save <name> <hash> <text>` | Replaces the task file, for the panel. The hash is the one in `list --json` |
| `rename <name> <new name>` | Moves the task file, its launchd job and its past runs. The new name must be free, also of past runs of a deleted task |
| `delete <name>` | Deletes the task file and its launchd job. Its past runs stay |
| `skills <folder>` | Lists the skills that a prompt can call in this folder, as JSON for the panel |
| `sync` | Makes the launchd jobs match all task files, and approves them |
| `uninstall` | Removes all launchd jobs, and keeps the task files |
| `--skill` | Prints the manual for agents |

## Move or remove it

The launchd jobs have the full paths of the script, `node` and `hc`. After you move one of them, run `agent-schedule sync`. Also run it when the panel says that node was moved or removed.

To remove the mod, first remove its jobs. launchd would otherwise keep starting a script that is gone:

```sh
agent-schedule uninstall
```

If it says that a task is running, run it again after that task is done. Then delete:

- `~/.config/herdr-app/mods/scheduled-tasks`
- `~/.claude/skills/schedule-task`, if you copied it
- `~/.config/agent-schedule`, which has your task files
- `~/.local/state/agent-schedule`, which has the past runs

## Keep your tasks in git

`~/.config/agent-schedule/tasks` can be a link to a folder in a private repo. On another Mac, make the same link and run `agent-schedule sync` there.
