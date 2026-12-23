# Agent tasks

Herdr's own `main` layout with a third side panel, Tasks, next to Files and Changes. It shows each coding agent's task: the goal, the steps and the notes to review. It reads the task files that agents keep in `.agents/tasks/`, from every git worktree of the shown repo.

![Agent tasks](preview.png)

## What you see

- **Window:** `main` unchanged: a 268 px sidebar, a 46 px tab bar, the panes, and a side panel of 368 px (280 to 900) that starts hidden. All colors come from `theme()`.
- **Tab bar:** a **Tasks** button with a checklist icon after Files and Changes. Its background is `selected` while the panel is open on Tasks.
- **Panel header:** 32 px, "Tasks".
- **Task list:** one outline, 13 px text in `sheet-side`'s style. Tasks in progress first, then open, then done.
  - Each task is a 30 px row: a chevron, the title (`foreground` in progress, else `muted`), a 44 × 4 px progress bar and the count of finished steps, such as 2/4. The bar is `working`, and `ansi2` with the count when the task is done. It hides when the panel is under 320 px wide. The tooltip is the branch.
  - The agent's status:
    - Waiting for an answer: a **Needs you** chip, `blocked` on a tint of it.
    - Finished while you weren't looking: a **Finished** chip, `done` on a tint of it.
    - Working: a turning `working` spinner.
    - Idle: nothing.
  - Icons on hover:
    - Play, **Start an agent**: on tasks that aren't done and have no working or waiting agent.
    - Pencil, **Open todo.md**: on every task.
    - Trash, **Move to Trash**: on done tasks.
- **Unfolded task:** under its row, with a `border` line on the left.
  - One line: the source issue, in `accent` when it has a web address, then in `dim` the branch and "5m ago", each after a small icon.
  - The branch line, hidden when there is no change and no pull request:
    - Changes since the base, in `dim`: "2 commits · 4 files", then +106 in `ansi2` and −1 in `ansi1`.
    - The pull request: #42 in `accent`, then passed in `ansi2`, failed in `ansi1`, running in `working`, or merged or closed in `dim`.
    - A **Fix CI** chip, `ansi1` on a tint of it, in place of "failed" when no agent works on the task or waits there.
    - **Review diff** in `muted`, at the right.
  - The goal, in `muted`.
  - The steps: an `ansi2` check for done, a `working` dot for the first unfinished step and a ring for the rest.
  - **Notes** with their count, one more fold. Each note starts with its kind: Decision, Assumption, Note, Question, Risk or Not done. Only Question has a color, `blocked`.
- **Empty states:** "Loading tasks…", "Not in a git repo", "No tasks in this repo".

## How it behaves

- **Agent status:** which task an agent, in any tab on the shown machine, is on:
  - The task its terminal names, in the checkout its folder is in: the terminal's `task` label (set by the Claude Code hook, or by the agent with `hc label $HC_TERMINAL_ID task=<slug>`), else the message **Start an agent** started it with.
  - Without one, the task in progress there that changed last and that no other agent names. This is a guess.
  - A done task counts only for a finished agent, when its `todo.md` changed in the 30 minutes before the agent finished, because agents often set the task to done in their last turn.
  - When worktrees sit inside each other, the inner one counts. With several agents on a task, Needs you comes first, then Finished, then working. Finished goes away once you look at the agent.
- **Which repo:** the focused pane's folder, on that pane's machine.
- **Order:** within each status, the current checkout first, and in each checkout the task whose folder name or source has the branch's issue key (`feat/eng-123-export` matches `eng-123-order-export`).
- **Folds:** a click on a task or on Notes folds or unfolds it. The first task in progress starts unfolded, with its notes.
- **Agent mark:** a click on the chip or spinner goes to the agent.
- **Source issue:** a click opens it in the browser when `Source:` has a web address.
- **Start an agent:** opens a tab named after the task in the shown space, in the task's checkout, and tells the agent to continue that task folder. It starts Claude Code when it's installed, else the installed agent you start most. It is always a new agent, because an idle one can still be full of other work.
- **Open todo.md:** opens VS Code, else the default editor. Hidden for repos on other machines.
- **Move to Trash:** moves the task's folder without asking, and shows an error when it can't. Hidden for repos on other machines.
- **Changes:** the numbers belong to the branch, so tasks in one checkout show the same ones. They count commits, uncommitted work and new files, without `.agents/`. The base is where the branch left the first of `origin/HEAD`, `origin/main`, `origin/master`, `main` and `master` that exists. Without one, only uncommitted work counts.
- **Review diff:** opens a tab in the task's checkout with the same changes in git's pager. Always a new tab, so the diff is current. It doesn't use Herdr's Changes panel, because that shows only uncommitted work.
- **Pull request:** the one `gh` finds for the checkout's branch, never for `main` or `master`. One failed check makes it failed, else one unfinished check makes it running. A check that ran again counts once, with its last run. A click opens the pull request. Nothing shows when `gh` is missing, signed out or finds none.
- **Fix CI:** starts an agent as **Start an agent** does, in a tab named "Fix CI: " and the task. Its message names the task folder and the pull request, and tells it to find the failed checks with `gh`. This agent also shows on a done task. The message leaves out the names of the checks, because a stranger's pull request can set them.
- **Tasks button:** opens the panel, or hides it when it already shows Tasks.
- **Updates:** the files are read every 5 seconds while the panel shows, and not at all while it is hidden. The changes are counted every 30 seconds, and the pull request is read every 3 minutes, both only in checkouts with an unfolded task. Only the spinner animates.

## Built from

- `layouts/tasks.json`: `main` with two changes. The `tabs` block uses `agent-tabs`, and the `panel-body` stack has a third block, `tasks`, with `agent-tasks`.
- `mods/agent-tasks`: no props, works as a layout block, a pane or an overlay.
  - `main.js`: the view.
  - `tasks.js`: the shell script that prints the task files, the parsers for them and their order.
  - `branch.js`: the branch's changes, its diff and its pull request.
  - `agents.js`: which agent is on which task, and how to start one.
  - `visible.js`: whether the layout shows the mod.
  - `tasks.svg`, `trash.svg`, `play.svg`: the icons of the Tasks button, **Move to Trash** and **Start an agent**.
- `hooks/herdr-task.sh`: a Claude Code PostToolUse hook for Edit, Write and Bash. It sets the terminal's `task` label when a tool call changes a task's `todo.md`. Optional. `herdr-task.test.sh` is its test.
- `mods/agent-tabs`: a clone of the shipped `sheet-tabs` with the Tasks button.
- Shipped mods: `sheet-side`, `sheet-pane`, `files`, `changes`, and the icons of `workspace-chrome`.
- From `herdr`: `spaces`, `panes`, `agents`, `terminals`, `focused`, `layout`, `window`, `props`, `theme`, `checking`, `exec`, `knownAgents`, `notify`, `run("agent.focus")`, `run("tab.new")`.
- Programs: `sh` and `git` (`rev-parse`, `worktree list`, `merge-base`, `rev-list`, `ls-files`, `diff`) with `mktemp` and `awk` to read. `gh` (`pr view`) for the pull request, optional. `open` or `xdg-open` for the pencil and the issue, `trash` or `gio` for the Trash. The hook uses `bash`, `jq`, `git` and `hc`.

The files, one folder per task in `<checkout>/.agents/tasks/<slug>/`:

- `todo.md`: a `# Title`, `Status:` (`open`, `in-progress`, `done`), an optional `Source:`, and one top-level checkbox per step. A `## Task 1: ...` heading with checkboxes under it is also one step. Bullets under `## Notes` start with `Decision:`, `Assumption:` or `Not done:`.
- `plan.md`, optional: `## Overview` (its first paragraph is the goal), `## Architecture Decisions`, `## Open Questions` and `## Risks` (a table).

## Watch out

- **Names:** the code contains the mods' own names. To rename a mod, also change its `mods/<name>/` icon paths, the `mod` names in `layouts/tasks.json`, `"agent-tasks"` in `visible()` in `main.js`, and `mod: "agent-tabs"` in the clone's popup. `agent-tabs` also loads `mods/agent-tasks/tasks.svg`.
- **Access:** `agent-tasks` runs programs and reads files in the shown repo's worktrees. Its only network use is `gh`. **Move to Trash** is the only change it makes to the person's files.
- **Polling:** worktrees come and go and folders on other machines can't be watched, so the panel polls.
- **Hidden copies:** a mod in a hidden column or behind another stack child keeps its timers. Check the layout before reading.
- **`stat`:** GNU and BSD versions take different flags. Try `stat -c %Y` first, then `stat -f %m`.
- **Zoom:** `on_size_change` reports sizes after zoom. Divide by `settings().zoom` before comparing them with a px size.
- **Age text:** redraw once a minute even when the files are the same, or "5m ago" stops.
- **Code fences:** skip them when parsing. They can hold example headings and checkboxes.
- **`agent-tabs`:** Herdr updates don't reach a clone. Compare it with `sheet-tabs` after an update.
- **Limits:** the first 64 KB of each file. Reading needs a POSIX shell, so Windows without WSL doesn't work.
- **New files in the diff:** `git diff` leaves out untracked files. Add them with `--intent-to-add` to a copy of the index (`GIT_INDEX_FILE`), never to the repo's own.
- **`gh` account:** a mod uses `gh`'s active account, not a `GH_TOKEN` that your shell sets per folder. Pull requests that account can't see don't show.
- **Hook limits:** it sets no label when the command doesn't contain the task's folder name, for example after `cd` into that folder, or when the `todo.md` is in another worktree than the agent's folder.
- **Setup:** the panel stays empty until agents write task files. `task-folders.md` has the instructions to give them.

## Done when

- `herdr-app check` passes for both mods, and `herdr-app status` shows no errors in the `tasks` layout.
- The Tasks button opens and closes the panel.
- A `todo.md` with one ticked and two open steps shows 1/3, with a check, a dot and a ring.
- Tasks from a second worktree show with that worktree's branch.
- A branch with a commit, an uncommitted edit and a new file counts all three, **Review diff** shows them, and `git status` stays the same.
- A branch with an open pull request shows its number and passed, failed or running. Without `gh`, the rest of the panel stays the same.
- Ticking a step in the file shows in the panel within about 5 seconds.
- A blocked agent in a checkout with a task in progress puts **Needs you** on that task, and a click on it goes to the agent. A working one shows the spinner.
- With the hook installed, a Claude Code agent that edits a `todo.md` gets that task's label in `hc`, and its mark moves to that task.
- `herdr-app do pane.split '{"direction":"right","mod":"agent-tasks"}'` shows the same tasks in the `main` layout.
