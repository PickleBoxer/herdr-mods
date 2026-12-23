# herdr-mods

Mods and layouts for the [Herdr](https://herdr.dev) desktop app, one folder each.

| Folder | What it is |
|---|---|
| [`agent-tasks`](agent-tasks) | A layout with a Tasks panel: the tasks your coding agents keep in `.agents/tasks/`, from every worktree of the shown repo |

![The Tasks panel beside an agent](agent-tasks/preview.png)

## Install agent-tasks

Needs git, and macOS or Linux on the machine with the repo. Copy the files into Herdr's folder:

```sh
git clone https://github.com/PickleBoxer/herdr-mods.git
cp -R herdr-mods/agent-tasks/mods herdr-mods/agent-tasks/layouts ~/.config/herdr-app/
herdr-app do layout.switch '{"name":"tasks"}'
```

This replaces files of the same name: `mods/agent-tasks`, `mods/agent-tabs` and `layouts/tasks.json`. You can delete the clone afterwards.

Click **Tasks** at the top right to open the panel. ⌘⇧L switches between layouts.

To keep your own layout, copy only `mods/agent-tasks` and open the panel one of these ways:

- **Pane:** `herdr-app do pane.split '{"direction":"right","mod":"agent-tasks"}'`
- **Popup on a key:** add `"cmd-alt-t": "mod.open:agent-tasks"` to `global` in `~/.config/herdr-app/keys.json`
- **Layout block:** `{ "id": "tasks", "type": "block", "content": { "mod": "agent-tasks" } }`

To update, copy the files again from a new clone.

The panel runs `git` and `sh` to read the task files, every 5 seconds while it shows, and to count what the branch of an unfolded task changed, every 30 seconds. It never edits those files. The only change it can make is moving a done task's folder to the Trash, when you click that icon. The play icon on a task starts an agent on it in a new tab: Claude Code, or the installed agent you start most. **Review diff** opens a new tab with everything the branch changed since its base, committed or not. With the [GitHub CLI](https://cli.github.com) (`gh`) installed and signed in, the panel also shows the pull request of an unfolded task's branch and whether its checks passed. It asks GitHub every 3 minutes, only while it shows, and never for `main` or `master`. That is its only use of the network. Without `gh` it shows no pull request.

## Set up your agents

The panel doesn't write task files. Your agents do, so tell them how. If you use the [pickle](https://github.com/PickleBoxer/pickle) plugin for Claude Code, its skills already do. Otherwise add the text below to one of these files:

- **For you, in every project:** `~/.claude/CLAUDE.md` in your home folder (Claude Code).
- **For everyone in one repo:** `CLAUDE.md` in the repo's root, or `AGENTS.md` for other agents.

````markdown
## Task folders

Keep work that changes code in several steps in `.agents/tasks/<slug>/` at the root of the checkout you work in. Skip it for quick fixes and questions.

- **Before you end a turn that changed code, update `todo.md`:** tick finished steps, add new decisions and assumptions under `## Notes`, and set `Status:`.
- Before starting, list `.agents/tasks/` (search tools skip it) and continue the folder for this work if there is one. Never overwrite another folder.
- Slug: the issue key plus a short title (`eng-123-order-export`), or only the title.
- Keep the folders out of git: create `.agents/tasks/.gitignore` with one line, `*`, if it isn't there.
- Write `todo.md` before the first edit, and tick each step as soon as it is done and tested. Set `Status:` to `open`, `in-progress` or `done`, and leave out `Source:` without an issue:

```markdown
# Export orders as CSV

Status: in-progress
Source: ENG-123 (https://linear.app/acme/issue/ENG-123)

- [x] Add the export endpoint
- [ ] Add the download button

## Notes

- Decision: stream the file, because large exports ran out of memory
- Assumption: admins only
- Not done: XLSX
```

- `## Notes` holds what a reviewer needs to know, one line each.
- Add `plan.md` only for a design worth recording: `## Overview`, `## Architecture Decisions`, `## Open Questions`, `## Risks`.
````

If a task's "updated" time is old while its agent works, the agent isn't ticking its steps.

### Show each agent on its own task

The panel shows an agent's status on the task it works on. An agent that the play icon started is already matched to its task. For other agents the panel guesses: the task in progress in the agent's checkout that changed last. The guess can be wrong when a checkout has several tasks in progress. To make it exact, let the agent's terminal name the task.

**Claude Code:** install the hook. When Claude Code changes a task's `todo.md`, the hook labels the agent's Herdr terminal with that task. It needs `jq` and `git`, and does nothing outside Herdr. Copy it from the clone:

```sh
mkdir -p ~/.claude/hooks
cp herdr-mods/agent-tasks/hooks/herdr-task.sh ~/.claude/hooks/
```

Then add it to `~/.claude/settings.json`. If you already have `PostToolUse` hooks, add only the inner object to that list:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write|Bash",
        "hooks": [{ "type": "command", "command": "$HOME/.claude/hooks/herdr-task.sh" }]
      }
    ]
  }
}
```

The hook sets no label in two cases:

- The command doesn't contain the task's folder name, for example after `cd` into the task folder.
- The `todo.md` is in another worktree than the agent's folder.

**Other agents (Codex, pi):** add this line to the instructions above:

```markdown
- When you start or switch to a task and `$HC_TERMINAL_ID` is set, run `hc label $HC_TERMINAL_ID task=<slug>`, so the Tasks panel shows you on it.
```

## Develop

Link the mods from your clone instead of copying them. Herdr doesn't notice changes inside a linked folder, so make the link again after an edit:

```sh
ln -sfn "$PWD/agent-tasks/mods/agent-tasks" ~/.config/herdr-app/mods/agent-tasks
```

Check a change with:

```sh
node --test agent-tasks/mods/agent-tasks/*.test.mjs
agent-tasks/hooks/herdr-task.test.sh
herdr-app check agent-tasks/mods/agent-tasks
```

## Credits

- The first look of the Tasks panel was based on `cc-tasks` from [herdr-plugins](https://github.com/digitaltracer/herdr-plugins), under the MIT license ([LICENSES/herdr-plugins.txt](LICENSES/herdr-plugins.txt)).
- `agent-tabs` is a clone of Herdr's own `sheet-tabs` mod with a Tasks button, and the `tasks` layout is Herdr's `main` with the panel added.

## License

MIT, see [LICENSE](LICENSE).
