# Agent tasks

A Herdr layout with a Tasks panel. The panel shows the tasks your coding agents keep in `.agents/tasks/`, from every worktree of the shown repo. A second panel lists your open Linear issues, and a third your open pull requests and review requests.

![The Tasks panel beside an agent](preview.png)

## Install

You need git, and macOS or Linux on the machine with the repo. Give this prompt to a coding agent:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/PickleBoxer/herdr-mods/tree/main/agent-tasks
Then follow "Set up your agents" in its README.md. Ask me before you change my files.
```

Or copy the files yourself. This replaces `layouts/tasks.json` and the mods `agent-tasks` and `agent-tabs` if you have them:

```sh
git clone https://github.com/PickleBoxer/herdr-mods.git
cp -R herdr-mods/agent-tasks/mods herdr-mods/agent-tasks/layouts ~/.config/herdr-app/
herdr-app do layout.switch '{"name":"tasks"}'
```

To update, run `git -C herdr-mods pull` and copy the files again. If an agent installed the layout, tell it to replace these files with the new versions, because by default it renames files instead of overwriting them.

The mods `agent-settings`, `linear`, `pulls` and `status` are now part of `agent-tasks`. If you installed them before, delete those four folders from `~/.config/herdr-app/mods/`.

Click **Tasks** at the top right to open the panel, and **Board** at the top left to see [all your work](#see-all-work-on-the-board).

### Keep your own layout

Copy `mods/agent-tasks`, then open the panel in one of these ways:

- **Pane:** `herdr-app do pane.split '{"direction":"right","mod":"agent-tasks"}'`
- **Popup on a key:** add `"cmd-alt-t": "mod.open:agent-tasks"` to `global` in `~/.config/herdr-app/keys.json`
- **Layout block:** `{ "id": "tasks", "type": "block", "content": { "mod": "agent-tasks" } }`

Pull requests, **Fix CI** and the Linear and PRs panels also need the `status` view. It draws nothing, but it only runs in a layout that shows it. Add it as a small block, at the bottom for example: `{ "id": "status", "type": "block", "size": { "px": 8 }, "content": { "mod": "agent-tasks", "props": { "panel": "status" } } }`. The Linear and PRs panels are blocks with `linear` and `pulls` as the `panel`.

## See all work on the board

Click **Board** before the tabs. It shows in place of the terminals, with a card per piece of work. The tabs and side panels stay as they are.

| Column | Work |
|---|---|
| **Needs you** | With an agent that waits for you, or a finished one you haven't looked at |
| **In progress** | With a working agent. Also your started issues, the blocked ones last, and draft pull requests without one |
| **In review** | Your other open pull requests, and issues in a review state |
| **Todo** | Your unstarted issues, the urgent ones first. No backlog or triage |

An agent, its Linear issue and its pull request are one card. An agent belongs to the issue or pull request it was started on, else to that of its [task](#set-up-your-agents), else to the pull request of its branch, else to the issue whose key is in its branch. When two of your pull requests have the same branch, that branch doesn't count.

Agents come from all spaces. Issues need a [Linear key](#set-up-linear) and pull requests need `gh`, both of the focused pane's folder, so they change with the focus. Unlike in the PRs panel, the pull requests are those of all repos of that account, without the ones that request your review.

Click a card to see its details in the side panel: its issue in the [Linear panel](#set-up-linear), else its pull request in the [PRs panel](#see-your-pull-requests), else its agent's task in the Tasks panel. A card without any of these has no click.

The buttons on a card do the same as in those panels:

- **Start agent** or **Continue:** on an issue with a task in the focused pane's repo, without an agent or pull request.
- **Create task:** the same, on an issue without a task. It makes the task in the focused pane's repo, so focus the right one first. The tooltip has the folder.
- **Fix CI**, **Address review** and **Resolve conflicts:** on a pull request that needs it, when its repo is open in a pane and no agent works on it.

Blocked issues and those in review have no button on the card.

An idle agent shows only on the card of an issue or pull request. The red number on **Board** counts only the agents that wait for you, not the finished ones.

To go back, click **Terminals**, any tab, or **Open** on a card. The board also closes when another pane gets the focus, such as after a click on another agent in the sidebar. A click there on the agent that already has the focus does nothing, because Herdr doesn't tell mods about it.

**Switch between terminals and board** in the command palette does the same. For a key, add the command to `global` in `~/.config/herdr-app/keys.json`, for example `"cmd-shift-b": "agent-tasks.board"`. The command needs the `status` block in the layout.

## Set up Linear

Optional. The **Linear** button shows in folders with a Linear API key.

1. In Linear's settings, create a personal API key. Read access is enough.
2. Set it as `LINEAR_API_KEY`, for all folders in your shell's profile or per folder with [direnv](https://direnv.net):

   ```sh
   export LINEAR_API_KEY=lin_api_...
   ```

Don't commit the key: keep the file with it out of git.

The panel lists the open issues assigned to you, at most 100, and says so when there are more. They are grouped by state. Click a state to fold it: blocked and backlog ones start folded. A row also has the number of the issue's pull request, in the color of its status, and the agent that works on it. Click an issue to see its details at the bottom. With a task in the focused pane's repo, the **Task** tab above the title unfolds it in the Tasks panel. With a pull request, the tab with its number and status shows it in the [PRs panel](#see-your-pull-requests), or in the browser when that panel doesn't list it, such as a merged one. That is the one Linear links to the issue, else your open one with the issue's key in its branch or title. **Open in Linear** opens it in the browser, and **Create task** makes a [task folder](#set-up-your-agents) for it with its title, key, address and branch name, in the focused pane's repo, so focus the right one first. When the issue has a task, the button becomes **Start agent**, or **Continue** once a step is ticked, which starts a new agent on that task in a new tab. The agent first reads the issue and writes the steps, and switches to the task's branch or creates it before it changes code. When an agent already works on the issue, **Go to agent** takes you there. The `status` view reads them every 3 minutes while the window shows, or when you click the refresh icon, so keep its block in the layout. It never changes anything in Linear.

A click on the issue key of an unfolded task in the Tasks panel shows that issue here. The key comes from `Source:`. One from before the issue moved to another team also works.

## See your pull requests

Click **PRs** at the top right. The panel lists your open pull requests, then the ones that request your review, in the focused pane's repo and in the repos directly inside its folder. So a workspace folder shows those of all its repos. One that you open from another panel also shows when it is in another repo. Each row has the branch and one status, such as **Checks failed +2** when there are two more problems. Its number is gray for a draft, red with unresolved comments on its code, has the color of working agents while checks run, and is else green. Click one to see all its states, the size of its changes and when it last changed at the bottom. With a [Linear key](#set-up-linear), also its issue: the one that Linear links to the pull request, else the one whose key is in the branch, else in the title. The tab with its key shows it in the [Linear panel](#set-up-linear), or in the browser when that panel doesn't list it. When the focused pane's repo has a task for the branch, the **Task** tab above the title unfolds it in the Tasks panel. **Open on GitHub** opens it in the browser. The panel never changes anything on GitHub.

| Tab | What it lists |
|---|---|
| **All** | Everything |
| **Needs you** | Your own with failed checks, requested changes, unresolved comments or conflicts |
| **Reviews** | The ones that request your review |
| **Ready** | Your own that are approved, with passed checks, no unresolved comments and no conflicts. Drafts don't count |

A pull request without checks is never in **Ready**.

These buttons show when the panel finds the repo here:

- **Go to agent:** when an agent was started on this pull request, is on its task, or runs in that checkout.
- **Fix CI:** starts an agent on the failed checks of your own pull request, in a new tab.
- **Address review:** the same, for requested changes or unresolved comments. The agent checks each comment and tells you which ones it left out.
- **Resolve conflicts:** the same, for conflicts. The agent first asks you whether to merge the base branch or rebase, with a recommendation.

When the branch isn't checked out, the agent starts in the repo's main checkout. It is told to switch to the branch first, and to ask you if uncommitted work or another agent is in the way.

When the focused pane's repo has a task for the branch, the agent is told to read its `todo.md` first, and the Tasks panel shows the agent on that task.

The last three hide while an agent works or waits on the pull request, on its task or in the checkout where the new one would start, and during a rebase there. For reviews and conflicts, the agent is told not to push, and not to reply on GitHub, unless you [change the prompts](#change-the-agent-and-prompts).

The panel finds checkouts through your open panes: every worktree of the repo a pane is in, and of the repos directly inside the pane's folder. It doesn't look inside your home folder. During a rebase, a checkout still counts for the branch you rebase.

- It needs the [GitHub CLI](https://cli.github.com) (`gh`), signed in. If [direnv](https://direnv.net) sets `GH_TOKEN` for the focused pane's folder, it uses that account, so each folder sees the pull requests of its account.
- Requests to a team you are in don't show, only those to you.
- It finds repos by their git remotes. A repo without a remote shows nothing.
- It reads at most 50 of your own and 50 review requests, the last changed ones in all repos, and says so when there are more, because some of this repo can then be missing.
- The `status` view reads them every 3 minutes while the window shows, or when you click the refresh icon.

## Change the agent and prompts

Click the gear at the top right, or run **Agent settings** from the command palette.

The list has what the panels tell an agent they start. Click a prompt to edit it:

| Prompt | Used by |
|---|---|
| **Continue task** | The play icon in the Tasks panel, and **Start agent** or **Continue** in the Linear panel |
| **Fix CI** | The same button in the PRs panel |
| **Resolve conflicts** | The same button in the PRs panel |
| **Address review** | The same button in the PRs panel |

The opening, with the task or pull request and the task's branch, always stays. `{url}` becomes the address of the pull request. The defaults for reviews and conflicts also tell the agent not to push, so keep that in your text if you want it. **Full message** shows all of it for an example task or pull request, with your text in it. **Reset to default** brings back the original text after you save.

The changes are in `~/.config/herdr-app/agent-tasks.json`, so an update of the mods keeps them. You can also edit that file yourself. The `status` view reads and saves it.

With **Show the message before it's sent**, a dialog shows the agent, its folder and the message each time, so you can edit it for this one agent.

**Advanced** has the agent and its flags:

- **Agent** is the one that all three panels start. **Automatic** is Claude Code when it's installed, else the installed agent you start most. That one also starts on a machine without the agent you picked.
- **Flags** go to that agent when it starts, such as `--permission-mode plan` for Claude Code. Each agent has its own. Use quotes around a value with spaces. The message comes after the flags, so don't end with a flag that takes a list, such as `--allowedTools`.

## Set up your agents

The panel stays empty until your agents write task files. The [pickle](https://github.com/PickleBoxer/pickle) plugin for Claude Code already tells them to. Without it, add pickle's [`task-files.md`](https://github.com/PickleBoxer/pickle/blob/main/skills/planning-and-task-breakdown/references/task-files.md), which defines the format, to your agent's instructions:

```sh
{
  printf '\nKeep work that changes code in several steps in a task folder, as Task files describes.\n\n'
  curl -fsSL https://raw.githubusercontent.com/PickleBoxer/pickle/main/skills/planning-and-task-breakdown/references/task-files.md
} >> ~/.claude/CLAUDE.md
```

For one repo, add it to the repo's `CLAUDE.md` or `AGENTS.md` instead.

### Label Claude Code's task

The panels label the agents they start with their task. An agent that you start yourself shows on a task only when its folder is on the task's `Branch:`, so never on `main`. This hook labels the agent with the task's folder when it changes a `todo.md`, also one in another worktree. So an agent on `main` shows on its task after the first change.

When `Source:` has a Linear issue, the Linear panel shows the agent on it too, while the focused folder's repo has the task. The hook needs `jq`.

```sh
mkdir -p ~/.claude/hooks
cp herdr-mods/agent-tasks/hooks/herdr-task.sh ~/.claude/hooks/
```

Add it to `~/.claude/settings.json`. If you already have a `PostToolUse` list, add only the object inside it:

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

## Use the panel

| Click | What happens |
|---|---|
| A task | Shows its goal, steps, notes and branch |
| The play icon | Starts an agent on the task in a new tab |
| **Needs you**, **Finished**, the spinner or an agent's question | Goes to the agent |
| The terminal icon | Goes to an idle agent that worked on the task. It shows only when no agent is marked on the task |
| The issue key | Shows the issue in the [Linear panel](#set-up-linear), or opens it in the browser when that panel doesn't list it, such as a closed one or someone else's. Without a Linear key, it needs a web address in `Source:` |
| **Review diff** | Opens the branch's diff in a new tab, with uncommitted work. When the branch isn't checked out, only its commits. |
| `#42` | Shows the task's pull request in the PRs panel, or opens it in the browser when that panel doesn't list it, such as a merged one. It is the one of the task's branch: its `Branch:`, else the checked-out one. In a workspace folder, also from the repos directly inside it that have the branch. It is red when checks failed or it has conflicts. The buttons for that are in the [PRs panel](#see-your-pull-requests) |
| The pencil icon | Opens `todo.md` |
| The refresh icon at the top | Reads the pull requests again now. The time beside it is when GitHub last answered |
| The trash icon | Moves a done task's folder to the Trash |

The panel starts Claude Code, or the installed agent you start most, unless you [pick another one](#change-the-agent-and-prompts).

Pull requests need the [GitHub CLI](https://cli.github.com) (`gh`), signed in. If [direnv](https://direnv.net) sets `GH_TOKEN` for the folder, the panel uses that account. The `status` view asks GitHub every 3 minutes while the window shows, for the branches of the tasks last shown. The only change it makes to your files is moving a task to the Trash.
