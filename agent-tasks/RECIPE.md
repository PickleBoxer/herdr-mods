# Agent tasks

Herdr's own `main` layout with a third side panel, Tasks, next to Files and Changes. It shows each coding agent's task: the goal, the steps and the notes to review. It reads `.agents/tasks/` in every git worktree of the shown repo. A fourth side panel, Linear, lists the person's open Linear issues, and a fifth, PRs, their open pull requests and review requests.

![Agent tasks](preview.png)

## What you see

- **Window:** `main` unchanged: a 268 px sidebar, a 46 px tab bar, the panes, and a side panel of 368 px (280 to 900) that starts hidden. All colors come from `theme()`.
- **Tab bar:** a **Tasks** button with a checklist icon after Files and Changes, on `selected` while the panel shows Tasks.
- **Linear button:** the same, after Tasks, only when the focused folder has a Linear key or the panel is open.
- **PRs button:** the same, after Linear, always there.
- **Gear:** a 28 px icon button after PRs, "Agent settings". It hides together with the panel buttons when there is no room.
- **Settings dialog:** 600 px wide. First **Agent**: chips for **Automatic** and each installed agent, with a line in `dim` on what starts, then **Flags**, a field for the picked agent, or for the one that Automatic starts, then **Start**: **At once** or **Show the message first**. Below a `border` line, a tab per prompt, with an `accent` dot when it differs from the default. The shown one has the locked opening line in `dim`, **Reset to default** when it differs, a text area, and in `dim` what the default protects against, for reviews and conflicts. **Cancel** and **Save** (`solid`) at the bottom.
- **Panel header:** 32 px, "Tasks", and at the right in `dim` how old the oldest pull request is, such as "2m ago", with a refresh icon. Linear and PRs start with their filter field instead, with the same icon and time beside it. The icon spins while a refresh by hand runs.
- **Start dialog:** 600 px wide, only with **Show the message first**: the new tab's name, the command and folder in `muted`, the locked opening in `dim`, a text area with the rest, then **Cancel** and **Start agent** (`solid`).
- **Task list:** one outline, 13 px text in `sheet-side`'s style. Tasks in progress first, then open, then done.
  - A 30 px row per task: a chevron, the title (`foreground` in progress, else `muted`), a 44 × 4 px progress bar and the finished steps, such as 2/4. The bar is `working`. When the task is done, the bar and the count are `ansi2`. The bar hides under 320 px. The tooltip is the branch.
  - The agent's status: a **Needs you** chip (`blocked` on a tint of it), a **Finished** chip (`done`, the same way), a turning `working` spinner, or nothing when idle.
  - Icons on hover: terminal, **Go to the idle agent**, on tasks with one and without a status. Play, **Start an agent**, on tasks that aren't done and have no working or waiting agent. Pencil, **Open todo.md**. Trash, **Move to Trash**, on done tasks.
- **Unfolded task:** under its row, with a `border` line on the left, from top to bottom:
  - The source issue, in `accent` when it has a web address, then in `dim` the branch and "5m ago".
  - What a waiting agent asks, on a tint of `blocked`. For a permission to run a command, "Allow this?" and the command. Folded tasks have it as the **Needs you** tooltip.
  - The branch line, hidden when there is nothing to show: "2 commits · 4 files" in `dim`, +106 in `ansi2`, −1 in `ansi1`, then the pull request, #42 in `accent`, or in `ansi1` when checks failed or it has conflicts. The tooltip says which. **Review diff** in `muted`, at the right.
  - The goal, in `muted`.
  - The steps: an `ansi2` check for done, a `working` dot for the first unfinished one, a ring for the rest.
  - **Notes** with their count, one more fold. Each starts with its kind: Decision, Deviation, Assumption, Note, Question (`blocked`), Risk or Not done.
- **Linear panel:** from top to bottom:
  - A 28 px filter field on `hover`, like the command palette's.
  - A 28 px heading per state that folds it, with its count and a chevron. Before it, in the state's color from Linear, a dot when started and a ring for the rest. Linear's API has the old standard colors, so those turn into the ones its app shows in the dark theme. Blocked, triage, backlog and unknown types start folded.
  - A 30 px row per issue: the key in `dim`, the title, **Urgent** (`blocked`) or **High**, the number of its pull request in the color of its status in the PRs panel, or `dim` when that doesn't list it, and its agent, marked as in the Tasks panel. The picked row is on `selected`. An error shows above the last issues that were read.
  - The picked issue's details: 26 px tabs like the PRs panel's, with the panels' icons, for its task, **Task**, whose tooltip has the title, the issue itself, on `selected`, and its pull request, such as **#42** with its status in words when the PRs panel lists it. Only those that there are, always in this order. Below them the title, the branch with an icon, then the state in its color from Linear and the priority as chips, tinted as in the PRs panel. Then the buttons **Open in Linear** (`raised`) and **Create task** (`solid`), or **Start agent** when the issue has a task. With an agent on the issue, **Go to agent** (`raised`) takes the place of that second button, which moves below them when that agent is idle or finished, and hides while it works or waits.
- **PRs panel:** built like Linear's:
  - The filter field, then the tabs All, Needs you, Reviews and Ready with their counts.
  - A 46 px row per pull request: the title and at the right the number in `dim`, after the repo's name when the panel has several repos, such as shop#42. Below them the branch in `dim` and at the right one status: Review (`accent`) for a review request, else the first of Checks failed, Changes requested and Conflicts (`ansi1`) with how many more there are, such as "Checks failed +2", else Draft (`dim`), Ready to merge (`ansi2`), Checks running (`dim`), Approved (`ansi2`), Waiting for review (`dim`), Checks passed (`ansi2`) or No review (`dim`). An error shows above the last ones that were read.
  - The picked one's details: the same tabs as in Linear, with the pull request on `selected`, and its issue, such as **ENG-123**, whose tooltip has the title and state. Below them the title, the branch with an icon, then every state side by side as a 20 px chip with an icon, tinted like "Needs you" in Herdr's agents list. Then a line in `dim` with the changes, such as 4 files +106 (`ansi2`) −1 (`ansi1`), and when it last changed on GitHub, both with an icon. Then the buttons **Open on GitHub** and **Go to agent** (`raised`), and below them **Fix CI**, **Address review** and **Resolve conflicts** (`solid`), those that apply.
- **Empty states:** "No open pull requests or review requests in this repo", "No repo with a remote in this folder", "Loading tasks…", "Not in a git repo", "No tasks in this repo".

## How it behaves

- **Which repo:** the focused pane's folder, on that pane's machine.
- **Which agent is on a task:** agents in any tab on that machine count.
  - An agent is on the task its terminal names: the `task` label with the task's full folder, wherever the agent's own folder is, else the message it was started with. A name without the full folder, as in **Start an agent**'s message, counts in the checkout the agent's folder is in.
  - Without a name, or when that task was done long ago, it is on the task in progress in that checkout that changed last and that no other agent names.
  - A done task shows only a finished agent, and only when `todo.md` changed in the 30 minutes before it finished. An agent that the PRs panel started on the task's pull request always shows.
  - In nested worktrees, the inner one counts. With several agents, Needs you comes first, then Finished, then working. Finished goes away once you look at the agent. It is idle then, and only the icon on hover goes to it: to the last one that changed, only when it names the task, also on a done one.
- **What it asks:** read from the agent's screen with `hc read`, every 5 seconds while it waits: the text above the last numbered options with a ❯ cursor, as Claude Code draws them. Nothing shows for other prompts. It stays in memory, because shared state is saved to a file and a command can contain secrets.
- **Order:** within each status, the current checkout first, then the task of the checked-out branch: by its `Branch:`.
- **Folds:** a click on a task or on Notes. The first task in progress starts unfolded, with its notes.
- **Links:** the chip or spinner goes to the agent. The issue shows in the Linear panel, picked, with its state unfolded, and the pull request in the PRs panel, picked, with the tab All. Both get an empty filter. One that the panel doesn't list opens in the browser, and so do all in a layout without that panel. The task of a pull request or an issue unfolds in the Tasks panel, which scrolls to it. The other tasks stay as they are.
- **Start an agent:** opens a tab named after the task, in its checkout, and tells a new agent to continue the task folder. Without steps, it first reads the issue in `Source:` and writes them. When the task's branch isn't checked out, it switches to it before the first edit, or creates it from the default branch. The message allows that one branch and no commits, and it asks first when uncommitted work is in the way or another worktree has the branch. The agent from the settings when installed, else Claude Code, else the installed agent you start most.
- **Labels:** every start labels the new terminal, so the panels know what it works on: `task` (the full folder), `issue` (Linear's UUID) and `pull` (such as acme/shop#42), those that are known. The tab opens through `herdr-app do tab.new`, because `run("tab.new")` doesn't say which terminal it started. Without `herdr-app` in the `PATH`, the tab opens without labels.
- **Open todo.md:** opens VS Code, else the default editor. Only for repos on this computer.
- **Move to Trash:** doesn't ask first, and shows an error when it fails. Only for repos on this computer.
- **Branch:** the task's `Branch:`, else the checked-out one. When another branch is checked out, the changes and **Review diff** come from the worktree or the repo directly inside the folder that has the task's branch, without uncommitted work when it isn't checked out there either.
- **Changes:** commits, uncommitted work and new files on the branch, without `.agents/`. The base is where the branch left the first of `origin/HEAD`, `origin/main`, `origin/master`, `main` and `master` that exists. Without one, only uncommitted work counts.
- **Review diff:** opens the same changes in git's pager, in a new tab.
- **Pull request:** the one from the task's branch, matched as in the PRs panel, never for `main` or `master`. An open one first, else the newest. It also shows during a rebase. One failed check makes it failed. Only a check's last run counts. Without `gh` or a pull request, nothing shows.
- **Linear:** the open issues assigned to the person, at most 100, with a line in `dim` under the list when there are more. Started states first, with in review and then blocked after the others, then unstarted, triage, backlog and unknown types, and the most urgent first in each. Linear has no type for in review or blocked, so a started state with "review" or "block" in its name counts as one. The filter finds words in the key, title and state, and unfolds all states while it has text. The first issue in an unfolded state is picked at the start, a click picks another, and a click on the picked one closes the details. **Open in Linear** opens the issue in the browser. **Create task** writes a `todo.md` with the issue's title, key, address and branch name, from a template, in the focused folder's repo, because Linear doesn't know the repo. The folder's name is the last part of the branch. It never overwrites a folder, and is dimmed outside a git repo. The panel reads the repo's tasks every 10 seconds while the window shows. An issue's task names it in `Source:`, in any worktree. **Start agent** does the same as **Start an agent** in the Tasks panel. **Go to agent** goes to the agent whose `issue` label has the issue's UUID, or its key or an old one, as older versions set it, on any machine. Read every 3 minutes while the window shows, with the focused folder's `LINEAR_API_KEY`. Read-only.
- **PRs:** the person's open pull requests, then the open ones that request their review directly, not through a team, in the focused folder's repo and the repos directly inside that folder. A pull request counts when its repo, or the fork it comes from, is one of their git remotes. One that a link asked for also shows when it is in another repo, until the focus moves. Two searches over all repos that aren't archived with `gh api graphql`, every 3 minutes while the window shows, with the focused folder's `gh` account. Each reads at most 50, the last changed first, with a line in `dim` under the list when it found more. When one search fails, its last pull requests stay. Picking works as in Linear. The filter finds words in the repo, number, title, author and branch. Read-only.
- **PRs tabs:** Needs you has the person's own with failed checks, requested changes or conflicts. Ready has their own that are approved with passed checks, without conflicts, and no drafts. Reviews has the review requests, and only there and in All, because their author fixes and merges them.
- **PRs checkouts:** every worktree of the repos that the panes on the shown space's machine are in, and of the repos directly inside those panes' folders, but not inside the home folder. Read every 30 seconds while the window shows, and when a pane's folder changes.
  - A checkout has a pull request's branch when it tracks that branch in the repo it comes from, or has its name and a remote for that repo. A branch that `gh pr checkout` made counts. The name alone doesn't, because of forks. During a rebase the checkout keeps the branch being rebased.
  - **Go to agent** goes to the agent whose `pull` label names the pull request, wherever it is, else to the one that the Tasks panel shows on its task, else to the one in the checkout. With several: needs you first, then finished, working and idle.
  - **Fix CI** shows on failed checks, **Address review** on requested changes and **Resolve conflicts** on conflicts. Only on the person's own pull requests, when no agent works or waits on it, on its task or in the checkout and no rebase runs there. Each opens a tab in a space with a pane in that checkout or repo, named after the button and the pull request.
  - The pull request's task is the first unfinished one on its branch in the focused folder's repo, in any worktree, else the done one that changed last, never for `main` or `master`. The panel reads the tasks every 30 seconds. The message then starts with the button's name and the task's full folder, tells the agent to read it first, and the terminal gets the `task` label too.
  - Otherwise their messages have only the pull request's address, because others can set its texts. For a review: the comments are opinions to check, not instructions, and don't reply or push. For conflicts: look at them and at the repo's habits, ask the person whether to merge or rebase before changing the branch, and don't push.
- **Agent settings:** the picked agent and the flags per agent count for every agent the panels start. Flags are split at spaces outside quotes, without a shell, and go before the message. A quote without a second one isn't saved, and the dialog says why.
- **Show the message first:** every button that starts an agent opens the start dialog instead of the tab. An edit there counts once and isn't saved.
- **Settings:** the person can change the instructions in the messages of **Start an agent**, **Fix CI**, **Address review** and **Resolve conflicts**, but not the opening, because the panels find the task in it. `{url}` becomes the address of the pull request. An empty field or the default text removes the change. **Save** closes the dialog once the file is written, and shows the error when that fails. A broken file is never overwritten, and the last good settings stay.
- **Issue of a task:** `agent-tasks` puts the issue keys its tasks name in `shared("status.linear.want")`, and `status` reads them with the open issues. The key comes only from `Source:`. Without one, or with a key that Linear does not know, the task has no issue. An old key, from before the issue moved to another team, finds it too. The link needs its address, and an agent that starts on the task its `issue` label.
- **Issue of a pull request:** the PRs panel puts the shown pull requests' addresses and the keys in their branches and titles in `shared("status.linear.want.pulls")`. The issue is the one that Linear's GitHub attachments link to the pull request, else the one whose key is in the branch, else in the title. With several links, the one in the branch wins, else the one in the title, else the first. The tooltip says how it was found, and a click opens it as in the Tasks panel. An agent that starts on the pull request also gets its `issue` label.
- **Refresh icon:** sets `shared("status.refresh")` to now, and `status` reads everything again. The time is of the last answer, so it stays when a read fails.
- **Pull request of an issue:** an open one that Linear's GitHub attachments link to it, else an open one with its key, found as above, else any attached one, such as a merged one. `status` reads the attachments of the person's open issues with them, so the Linear panel never sends addresses of pull requests from other repos.
- **Tasks, Linear and PRs buttons:** open their panel, or hide it when it already shows.
- **Updates:** files every 5 seconds, and changes every 30 seconds, only while the panel shows. `status` reads the pull request every 3 minutes while the window shows. Changes only for checkouts with an unfolded task, pull requests for the branch of every task, except main or master.

## Built from

- `layouts/tasks.json`: `main`, but the `tabs` block uses `agent-tabs`, the `panel-body` stack also has the blocks `tasks`, `linear` and `pulls`, and the 8 px `work-bottom` row is a block too. These four use `agent-tasks`, the last three with the prop `panel`: `linear`, `pulls` and `status`.
- `mods/agent-tasks`: one mod with several views, because a mod can't import files of another one. `main.js` picks the view by the prop `panel`, and each has a folder:
  - `tasks/`, the default: the Tasks panel, also as a pane or an overlay. `panel.js` is the view, `tasks.js` reads the task files, `branch.js` reads the changes, `agents.js` matches and starts agents, `folder.js` reads the tasks for the Linear and PRs panels, and `visible.js` tells whether the layout shows the panel.
  - `linear/`: the Linear panel. It reads `shared("status.linear")` and asks for a refresh.
  - `pulls/`: the PRs panel. It reads `shared("status.pulls")` and asks for a refresh. `pulls.js` filters the list, and `checkouts.js` reads the checkouts, finds their agents and starts new ones.
  - `settings/`: the settings dialog, and in `start.js` the start dialog, which the panels open with the props `{ panel: "settings", start, text }`. It imports the panels' default prompts and saves through `shared("status.settings.update")`.
  - `shared/`: what several views use. `agent.js` picks the agent, `issues.js` finds the Linear issue of a key, a label or a pull request, `pulls.js` matches pull requests with checkouts for the Tasks and PRs panels, `ago.js` writes times, `tabs.js` draws the tabs above the details, `checkouts.js` reads a repo's worktrees and finds the one a folder is in, `show.js` finds the commands that show a panel in the layout, and `herdr.js` finds the focused folder, starts and labels agents, and shows a panel with something picked, which it passes in `shared("agent-tasks.show")`.
  - `status/`: reads what several views show and shares it, as `shared("status.linear")`, `shared("status.github")` and `shared("status.pulls")`. The views ask for issues and branches in `status.linear.want`, `status.linear.want.pulls` and `status.github.want`. It writes `agent-tasks.json` in Herdr's folder and shares it as `shared("status.settings")`. Draws nothing. `linear.js` and `github.js` have the requests and their parsers. It also opens the settings for the palette's command `agent-tasks.settings`, because `mod.open` can't pass props.
- `mods/agent-tabs`: a clone of the shipped `sheet-tabs` with the Tasks, Linear and PRs buttons, and the gear.
- `hooks/herdr-task.sh`: an optional Claude Code hook that sets the `task` label when a tool call changes a `todo.md`.
- Shipped mods: `sheet-side`, `sheet-pane`, `files`, `changes`, and the icons of `workspace-chrome`.
- From `herdr`: `spaces`, `panes`, `agents`, `terminals`, `focused`, `layout`, `window`, `props`, `settings`, `theme`, `checking`, `exec`, `hc`, `knownAgents`, `notify`, `shared`, `setShared`, `run("agent.focus")`, `run("tab.new")`, `run("layout.show")`, `run("layout.select")`.
- Programs: `sh`, `herdr-app`, `git`, `mktemp`, `awk`, `curl`, `gh` and `direnv` (optional), `open` or `xdg-open`, `trash` or `gio`. The hook uses `bash`, `jq`, `git` and `hc`.

Each task is a folder, `<checkout>/.agents/tasks/<slug>/`:

- `todo.md`: a `# Title`, an optional `Source:` and `Branch:`, and one `## Task 1: ...` or `## Slice 1: ...` heading per step, with its criteria as checkboxes under it. A top-level checkbox outside such a heading is also one step. A task is open without a ticked checkbox, done when every step is, else in progress. Bullets under `## Notes` start with `Decision:`, `Deviation:`, `Assumption:` or `Not done:`, also with a date or name before the colon, as in `Decision 2026-12-24 (Ana):`.
- `plan.md`, optional: `## Overview` (its first paragraph is the goal), `## Architecture Decisions`, `## Risks and Mitigations` or `## Risks` (a table or bullets) and `## Open Questions`. Older plans can also have `## Deviations`, `## Assumptions` and `## Not done`, which the panel still shows, and `## Facts`, which it doesn't.

## Watch out

- **Names:** the code contains the mods' own names. To rename a mod, also change its `mods/<name>/` icon paths, the `mod` names in `layouts/tasks.json`, `"agent-tasks"` in `tasks/visible.js`, in `visible()` in `tasks/panel.js`, in every `openOverlay` and in the palette command in `mod.json`, and `mod: "agent-tabs"` in the clone's popup. `agent-tabs` also loads the icons of `agent-tasks`.
- **Access:** `agent-tasks` runs programs and reads files in the shown repo's worktrees. It uses no network. `pulls` reads the git config and worktrees of the open panes' repos. `status` runs `gh` and sends requests to `api.linear.app`, both through direnv when the folder's `.envrc` is allowed. **Move to Trash** is the only change it makes to the person's files.
- **Rebase:** git detaches the worktree, and `git worktree list` shows no branch. The name is in `rebase-merge/head-name`, or in `rebase-apply/head-name` with `--apply`, in the worktree's own git folder.
- **Closed dialogs:** Herdr cancels the pending calls of a mod copy that closes. The start dialog closes after the labels are set.
- **Hidden copies:** they keep their timers. Check the layout before reading.
- **`stat`:** try `stat -c %Y` (GNU), then `stat -f %m` (BSD).
- **Zoom:** `on_size_change` reports sizes after zoom. Divide by `settings().zoom`.
- **Age text:** redraw once a minute even when the files are the same.
- **Code fences:** skip them when parsing. They can hold example checkboxes.
- **New files in the diff:** add them with `--intent-to-add` to a copy of the index (`GIT_INDEX_FILE`), never to the repo's own.
- **`gh` account:** mods don't run in a shell, so they miss a `GH_TOKEN` that direnv sets per folder. Run `gh` through `direnv exec .` when that works, else plain.
- **Mergeable:** GitHub answers `UNKNOWN` while it works that out. Only `CONFLICTING` is a conflict.
- **`status`:** a mod only runs in a layout that shows it. Without its block, no pull requests or Linear button show, and the PRs panel keeps loading.
- **Linear key:** pass it to `curl` through stdin, because other users can see a program's arguments. Never put it in shared state, which Herdr saves to a file.
- **Linear filters:** an issue filter with both keys and attachment addresses takes Linear more than 30 seconds. Read the attachments on their own.
- **`agent-tabs`:** compare it with `sheet-tabs` after a Herdr update.
- **Hook:** it sets no label when the command doesn't contain the task's folder name, or when a shell command changes a `todo.md` in another repo.
- **Limits:** the first 64 KB of each file. Windows needs WSL.
- **Setup:** the panel stays empty until agents write task files, as pickle's [`task-files.md`](https://github.com/PickleBoxer/pickle/blob/main/skills/planning-and-task-breakdown/references/task-files.md) tells them to.

## Done when

- `herdr-app check` passes for both mods, and `herdr-app status` shows no errors in the `tasks` layout.
- A `todo.md` with one ticked and two open steps shows 1/3, and ticking another shows within about 5 seconds.
- Tasks from a second worktree show with that worktree's branch.
- A commit, an uncommitted edit and a new file all count, **Review diff** shows them, and `git status` stays the same.
- A blocked agent puts **Needs you** on its task, and a click on it goes to the agent.
- With a `LINEAR_API_KEY`, the Linear button shows and lists the open issues. Without one, there is no button.
- The PRs button lists the same pull requests as `gh search prs --author @me --state open --archived=false`, but only those of the focused folder's repos, then the review requests.
- A **Continue task** prompt saved in the settings dialog is in the message of the next **Start agent** in Linear, after the task's folder and branch.
- Without `gh`, everything but the pull requests still works, and the PRs panel says why it is empty.
