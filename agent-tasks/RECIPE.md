# Agent tasks

Herdr's own `main` layout with a third side panel, Tasks, next to Files and Changes. It shows what each coding agent is working on: the goal, the steps with their progress, the decisions and assumptions to review, and what is left out. It reads the task files agents keep in `.agents/tasks/`, from every git worktree of the shown repo.

![Agent tasks](preview.png)

## What you see

- **Window:** `main` unchanged: a 268 px sidebar, a 46 px tab bar, the panes, and a side panel of 368 px (280 to 900) that starts hidden. All colors come from `theme()`.
- **Tab bar:** a **Tasks** button with a checklist icon after Files and Changes. Its background is `selected` while the panel is open on Tasks.
- **Panel header:** 32 px, "Tasks" on the left. On the right, a toggle such as "3 open or done" when there are tasks that are not in progress. It becomes "In progress only" when they show.
- **Waiting banner:** for each blocked agent in the shown tab, a box with a `blocked` border, "WAITING ON YOU" and the pane's name or title.
- **Task list:** only with two or more tasks, at most 220 px high. Each row has a dot (`working` in progress, `done` done, `dim` open), the title, the branch (`accent` for the current checkout, else `dim`) and the count of finished steps, such as 2/4.
- **Task detail:** 12.5 px text.
  - The title at 15 px and an **Open todo.md** button.
  - One `dim` line: folder name, branch, status and "updated 5m ago".
  - The source issue in `accent`.
  - GOAL, then STEPS with ✓ `done`, ◐ `working` for the first unfinished step and ○ `dim` for the rest.
  - DECISIONS AND ASSUMPTIONS, then NOT DONE OR OPEN. Each line starts with a small tag: DECISION, ASSUMPTION, NOTE, QUESTION, RISK or NOT DONE.
- **Empty states:** "Loading tasks…", "Not in a git repo", "No tasks in this repo", "No task in progress".

## How it behaves

- **Agent status:** a blocked agent in the shown tab adds the banner. Working, done and idle agents change nothing in the panel. The sidebar and tabs show them as in `main`.
- **Which repo:** the focused pane's folder, on that pane's machine.
- **Order:** the current checkout first, and in each checkout the task whose folder name or source has the branch's issue key (`feat/eng-123-export` matches `eng-123-order-export`).
- **Clicks:** a row selects its task, the banner focuses the agent, the toggle shows or hides open and done tasks. **Open todo.md** opens VS Code, else the default editor. It is hidden for repos on other machines.
- **Tasks button:** opens the panel, or hides it when it already shows Tasks.
- **Updates:** the files are read every 5 seconds while the panel shows, and not at all while it is hidden. Nothing animates.

## Built from

- `layouts/tasks.json`: `main` with two changes. The `tabs` block uses `agent-tabs`, and the `panel-body` stack has a third block, `tasks`, with `agent-tasks`.
- `mods/agent-tasks`: no props, works as a layout block, a pane or an overlay.
  - `main.js`: the view.
  - `tasks.js`: the shell script that prints the task files and the parser for its output.
  - `visible.js`: whether the layout shows the mod.
  - `tasks.svg`: the button's icon.
- `mods/agent-tabs`: a clone of the shipped `sheet-tabs` with the Tasks button.
- Shipped mods: `sheet-side`, `sheet-pane`, `files`, `changes`.
- From `herdr`: `spaces`, `panes`, `agents`, `focused`, `layout`, `window`, `props`, `theme`, `checking`, `exec`, `run("agent.focus")`.
- Programs: `sh` and `git` (`rev-parse`, `worktree list`) to read. `open` or `xdg-open` for the button.

The files, one folder per task in `<checkout>/.agents/tasks/<slug>/`:

- `todo.md`: a `# Title`, `Status:` (`open`, `in-progress`, `done`), an optional `Source:`, and one top-level checkbox per step. A `## Task 1: ...` heading with checkboxes under it is also one step. Bullets under `## Notes` start with `Decision:`, `Assumption:` or `Not done:`.
- `plan.md`, optional: `## Overview` (its first paragraph is the goal), `## Architecture Decisions`, `## Open Questions` and `## Risks` (a table).

## Watch out

- **Polling:** worktrees come and go and folders on other machines can't be watched, so the panel polls.
- **Hidden copies:** a mod in a hidden column or behind another stack child keeps its timers. Check the layout before reading.
- **`stat`:** GNU and BSD versions take different flags. Try `stat -c %Y` first, then `stat -f %m`.
- **Age text:** redraw once a minute even when the files are the same, or "5m ago" stops.
- **Code fences:** skip them when parsing. They can hold example headings and checkboxes.
- **`agent-tabs`:** Herdr updates don't reach a clone. Compare it with `sheet-tabs` after an update.
- **Limits:** the first 64 KB of each file. Reading needs a POSIX shell, so Windows without WSL doesn't work.
- **Setup:** the panel stays empty until agents write task files. The repo's README has the instructions to give them.

## Done when

- `herdr-app check` passes for both mods, and `herdr-app status` shows no errors in the `tasks` layout.
- The Tasks button opens and closes the panel.
- A `todo.md` with one ticked and two open steps shows 1/3, with ✓, ◐ and ○.
- Tasks from a second worktree show with that worktree's branch.
- Ticking a step in the file shows in the panel within about 5 seconds.
- A blocked agent in the shown tab adds the banner, and a click on it focuses the agent.
- `herdr-app do pane.split '{"direction":"right","mod":"agent-tasks"}'` shows the same tasks in the `main` layout.
