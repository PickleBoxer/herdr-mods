# Scheduled tasks

A page with the tasks that start Claude Code on a schedule: when each runs next, how its last run went, a menu to run, pause, resume, edit or delete it, and a button to add a new one. A click on a past run opens its terminal or continues its conversation. A script in the mod folder does the work through launchd, so tasks also run with Herdr closed. The [README](README.md) has the format of a task file and the commands.

## What you see

In the `tasks` layout it is a page in place of the terminals. The row **Scheduled** at the bottom of the sidebar opens it, 30 px high under a `border` line: a clock in `accent`, its name, and at the right its status. That is how many tasks need attention in `blocked`, else "Running" in `working`, else when the next task runs in `dim`. It is on `selected` while the page shows. In a folded sidebar only the clock shows, in the color of the status. As a popup or a pane it is the same view, only narrower. From 760 px on, it has the title "Scheduled tasks", 22 px, at the top, is at most 1020 px wide and shows the cards and the templates in two columns.

- **Tabs:** at the top left, **Yours** and **Templates**, 26 px high, the chosen one on `selected`. They are hidden while there are no tasks.
- **New task:** at the top right, a primary button (`solid` with `solid_foreground` text) with a plus, which opens a menu with **Set up with Claude** and **Set up manually**. Under 340 px, it is only a plus.
- **Templates:** six rows, each with an icon on `raised`, a title, what it does in `muted` and when it runs in `dim`.
- **Tools:** left of **New task**, three icons of 26 px in `muted`. They show only on **Yours**, and only when there are tasks:
  - **Search** opens a field under the tools, on `raised`.
  - **Filter** is a menu with **All tasks**, **This project**, **Active**, **Paused** and **Needs attention**. **Sort by** is one with **Next run**, **Last run** and **Name**. Their icons are `accent` when the choice is not the first one, and the tooltip says the choice.
- **Task:** a card on `surface` with a 1 px `border` and 10 px corners. Its name, `muted` when paused, and at the right its last run in the color of the status, such as "Finished 2h ago". Under it the first two lines of the prompt in `muted`, 12 px. Then in `dim`, 11.5 px, the next run ("Next: tomorrow 08:00", "Paused", "Only by hand", "Not scheduled" or "Broken") and the schedule when it repeats. Then a line per problem: errors of the file and a missing sync or node in `blocked`, and why the last run was skipped or failed in the color of its status.
- **Menu of a task:** `⋯` at the top right of the card, with **Run now**, **Pause** or **Resume**, **Edit**, a line, **Open last run**, a line, and **Delete** in `blocked`. An item that can't run is in `dim`, and its tooltip says why. **Delete** first asks under the card, with **Delete** and **Cancel**. On a card, **Resume…** only opens the task's page, where the switch and the menu resume it.
- **Task page:** a click on a card opens it in place of the list.
  - **Path:** at the top, 40 px high with a `border` line under it: **Scheduled tasks**, which goes back to the list, the task's name and its `⋯` menu.
  - **Header:** the name, 22 px, and the next run in `muted`. At the right **Run now** (`solid`) and a switch, `accent` when on, with **Active** or **Paused** beside it. When one can't run, it is dimmed and its tooltip says why. Then what **Delete** asks, and the problems but the one of the last run.
  - **History:** the past runs, the newest first: a dot and the status in its color, the time, how long it took in `dim`, and the reason under it. Without runs, an icon and "No runs yet".
  - **Settings:** instructions, schedule, folder, permissions with their hint, and model, denied tools, check and lateness limit when they are set, with a `border` line between them. A click on one opens the edit dialog, or its tooltip says why it can't. The instructions are cut after two lines, but not for a paused task, so that the person sees all of what the switch turns on.
  - From 760 px on, the settings are at the right of the history, else under it. Under 480 px, the name is 18 px, with the buttons under it.
- **Edit dialog:** 580 px wide, with filled fields on `raised` and no borders. At the top "Edit" and the task's name, and a close button. Then:
  - **Name**, in one field.
  - **Instructions**, which grows from 6 to 16 lines and opens with room for its text, so that the dialog doesn't change its height right after it opens, with **Use a skill** at the right of its label and a menu of permission modes under it. The mode `manual` is called "Ask first", because a schedule can be manual too. At the right of that line is a menu of models, which starts with Default.
  - **Trigger:** a menu with **Schedule** and **On demand**. For a schedule, a second menu has **Daily**, **Weekdays**, **Chosen days**, **Hourly** and **Once**, then a field for the time or the minute. **Once** has a field for the date before it, which starts at tomorrow, and refuses a time that has passed. Chosen days show under them as seven buttons, `solid` when on. A schedule in the file that is wrong shows as its text in the first menu, and stays until another one is picked.
  - **Folder:** a menu with the folders of the spaces on this computer, the task's own one and **Choose another folder…**. The path is beside it in `dim`.
  - **Advanced settings**, a fold with **Denied tools** without brackets, **Check first** and **Skip when late**: a title and a hint in `dim` at the left, the control at the right, and a `border` line between them. It starts open when the task uses one of them, and opens for an error in one.
  - "Runs on this Mac, also while Herdr's window is closed." in `dim`.
  - Only the fields scroll. At the bottom the error in `blocked`, **Cancel**, and **Save** (`solid`), which is off until something changes.
- **Skill list:** above the instructions while it is open: a field to find a skill by name, then up to 180 px of skills, each with its command and its description in `dim`.
- **New task dialog:** the same, but called "New scheduled task", with the underlined link **Set up with Claude instead** first, the active space's folder in **Folder**, "Starts paused." after the line in `dim`, and **Create**.
- **Empty:** a clock, "No scheduled tasks yet", **Set up manually** and the templates under a `border` line. Else "No tasks match" with **Clear search and filter**, or why the tasks can't be read in `blocked`.

## How it behaves

- **Colors:** running is `working`, needs you and failed are `blocked`, finished is `done`, skipped is `dim`.
- **Updates:** at once when the script writes a status, and once a minute while the panel shows.
- **Run now** starts the task's launchd job, also for a paused task. **Delete** removes the file and the job, but not the past runs. **Pause** and **Resume** change `enabled` in the file and sync that task. Resume sends the hash of the version that the panel showed, and fails if the file changed since.
- **Save** in the edit dialog changes only the edited fields in the file, removes the emptied ones, and syncs that task. When the script finds a mistake, or the file changed since the dialog opened, nothing is written and the dialog stays open with the error. A click beside the dialog closes it only while nothing in it has changed since it opened, also for a new task or a template.
- **A new name** in the edit dialog moves the file, the job and the past runs, and the task's page stays open. It is refused during a run, and when a task, or the past runs of a deleted one, has that name. It happens before the other changes are saved, so it stays when those are refused. It does not approve a file that changed since the last sync.
- **Open last run** does the same as a click on the newest past run.
- **Menus** open with a click, or with Enter, Space or an arrow key when they have the keyboard. ↑ and ↓ go around the ends, Home and End to them. Enter or Space picks. The item that the keys are on has `selected`, and the chosen one a check mark.
- **Choose another folder…** opens the system's folder picker. **Use a skill** lists the skills for the folder in the dialog, and a click puts that one at the start of the prompt, in place of the one that is there. While you type in its search field, ↑ and ↓ move through the skills and Enter picks. The one that the keys are on has `selected`, and a new search starts at the first. Esc closes an open menu first, then the list, then the dialog.
- **A click on a template** opens the dialog for a new task with its name, instructions and schedule. All of them use Auto and deny **Edit** and **Write**, because they only read.
- **Set up with Claude** in the menu does the same as the link in the dialog, without instructions. An error shows above the list.
- **Set up manually**, also from a template, starts with the folder where the active space's first terminal is, so that its runs open in that space. It is empty without a space, or when the space is on another machine.
- **Set up with Claude instead** closes the dialog and runs `claude` with `/schedule-task` and the instructions written so far, in a new tab. The tab opens in the space of the folder, else in the active one. Without the skill, the dialog stays open and says so.
- **Create** writes a paused task and syncs only that one. It never replaces a file, so a taken name is an error.
- **During a run**, all of these are blocked, because a running job can't be synced.
- **A click on a run** goes to the terminal that has its conversation. When there is none, a new tab runs `claude --resume` in the task's folder. It opens in the space whose first terminal is in that folder, else in the active one.
- **Search** finds tasks by name and prompt. Esc or a second click on the icon closes the field and clears it.
- **Filter and sort** are remembered. **This project** shows tasks whose folder is in a worktree of the focused repo. **Needs attention** shows those with an error, a missing sync, or a last run that failed or needs you. Tasks without a next or last run come last, by name.

### A run

1. launchd starts `agent-schedule run <name>`, with the hash of the approved file in its environment.
2. It is skipped when the file changed, the task is paused, it is too late, `check` fails, or the last run still works.
3. It closes the last run's terminal and starts Claude in a new one, with a new session ID, the task's permissions, model and denied tools.
4. It waits until Claude is done, records each change of status, and shows a notification when Claude finishes, needs the person or fails.

## Built from

- `page/task.js`: the page of one task.
- `mods/scheduled-tasks/main.js`: the panel. `panel/tasks.js` reads the tasks for it and for the row, each from one `agent-schedule list --json`.
- `panel/`: what the panel says, which tasks it lists, the templates and how it opens a run, without Herdr imports, so node can test it.
- `editor/`: the edit dialog. It opens as an overlay of the same mod with the prop `edit`, which for a new task has only a folder, or also the text and suggested name of a template, and sets `scheduled-tasks.saved` in `shared()` so that the panel reads the tasks again, and `scheduled-tasks.renamed` after a rename. `options.js` has what its menus offer and `trigger.js` turns a schedule into its choices and back, both without Herdr imports.
- `bin/agent-schedule`: the commands, in Node without dependencies. Beside it, `jobs.js` writes the launchd jobs, `run-task.js` runs Claude, `run-check.js` runs `check`, `run-state.js` keeps the runs, `skills.js` lists the skills for a folder, `node-path.js` picks the path of node and `notify.js` shows a notification.
- `shared/`: the task file's parser and the schedule's times, for the script and the panel.
- `skill/`: `SKILL.md`, a short skill to copy into `~/.claude/skills`, and `manual.md`, which `agent-schedule --skill` prints.
- Files: tasks in `~/.config/agent-schedule/tasks/<name>.md`, runs in `~/.local/state/agent-schedule/`, and jobs in `~/Library/LaunchAgents/dev.agent-schedule.<name>.plist`.
- From `herdr`: `appHome`, `checking`, `exec`, `focused`, `home`, `layout`, `openOverlay`, `closeOverlay`, `panes`, `pickFolder`, `props`, `settings`, `shared`, `setShared`, `spaces`, `terminals`, `theme`, `watchFolder`, `window`, `run("agent.focus")`, `run("terminal.keep")`, `run("space.select")`, `run("space.new")`, `run("tab.new")`, `run("layout.select")`.
- Programs: `node`, `claude`, `hc`, `launchctl`, `osascript`, `ps`, `git` and the person's login shell for `check`.
- The **Scheduled** row in the sidebar is `panel/row.js`, which counts the same tasks as the filter **Needs attention**, in a block with the prop `part`: `row`. `agent-tabs` shows that block, and sets `scheduled-tasks.opened` in `shared()` to the time it opened the page, so that the page takes the keyboard. Both blocks are hidden in the `tasks` layout. Both are part of [`agent-tasks`](../agent-tasks/RECIPE.md).

## Watch out

- **Access:** the mod runs the script, which starts Claude without anyone watching, runs the shell command in `check` and writes launchd jobs. It reads `~/.claude.json` to see if Claude trusts a folder, which Claude does not document.
- **launchd is shared:** `launchctl` works on the real jobs, also with another `HOME`. A `sync` in a test home would then remove the person's jobs. Put a fake `launchctl` first on the `PATH`, as `tests/bin/fake-home.mjs` does.
- **Skills** are read from files, with the rules in Claude's docs. The list leaves out old command files, and plugins that keep their skills outside `skills/`.
- **Running jobs:** removing a job from launchd stops its runner. `sync` and `uninstall` leave a running one alone and say so.
- **launchd's `PATH`** has neither `node` nor `hc`, so a job has their full paths. A versioned path of node is gone after an upgrade, so the job gets the link of Homebrew or fnm when it leads to the same node.
- **Runner's process:** it counts as alive only when its command ends with `agent-schedule run <name>`, because another process can get its ID after a restart. Keep that form in the job.
- **`hc wait`** returns after its own time limit, and at once while Claude still starts. Ask again in a loop.
- **Denied tools:** `--disallowedTools` takes a list, so put `--` before the prompt.
- **Clock changes:** count days by date, not by 24 hours.
- **Dates in the panel:** Herdr's engine has no `Intl`.
- **`package.json`:** the mod folder has one with `"type": "module"`. Without it, the script works in this repo, but in a copy it depends on the version of node.
- **Mod folder name:** the panel and the skill find the script at `mods/scheduled-tasks/`. Don't rename the folder.
- **Limits:** only macOS and Claude Code. 50 past runs for each task, without their output. No monthly schedules.

## Done when

- `scripts/check.sh` passes, and `herdr-app status` shows no errors.
- A new task file shows as **Paused**. After **Resume**, its next time shows and `launchctl list` has its job.
- **Run now** shows **Running**, then **Finished**, and a click on that run goes to its terminal. After the terminal is closed, a click opens the same conversation in a new tab.
- A task runs at its time with Herdr's window closed.
- After an edit of an enabled task's file, the panel says that it needs a sync, and its next scheduled run is skipped.
- `agent-schedule uninstall` leaves no `dev.agent-schedule.` job in `launchctl list`, and all the task files.
