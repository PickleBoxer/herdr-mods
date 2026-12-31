<h1 align="center">herdr-mods</h1>

<p align="center">
  Mods for the <a href="https://herdr.dev">Herdr</a> desktop app.<br>
  See what each coding agent is working on, and which one is waiting for you.
</p>

<p align="center">
  <a href="https://github.com/PickleBoxer/herdr-mods/actions/workflows/test.yml"><img alt="Test status" src="https://github.com/PickleBoxer/herdr-mods/actions/workflows/test.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="#the-mods">Mods</a> ·
  <a href="#install">Install</a> ·
  <a href="agent-tasks/README.md">Setup and usage</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

![Herdr with an agent in the middle and the Tasks panel on the right](agent-tasks/preview.png)

## The mods

These come together in one layout, [`agent-tasks`](agent-tasks/README.md). It has two mods: `agent-tabs`, and `agent-tasks` with all the rest.

| | Part&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | What it does |
|:-:|---|---|
| <img src="assets/agent-tasks.svg" width="40" alt=""> | [`agent-tasks`](agent-tasks/README.md#use-the-panel) | Adds the **Tasks** panel, with the steps, notes, and agent of each task in the repo. |
| <img src="assets/linear.svg" width="40" alt=""> | [`linear`](agent-tasks/README.md#set-up-linear) | Adds the **Linear** panel, with your open issues and a filter. |
| <img src="assets/pulls.svg" width="40" alt=""> | [`pulls`](agent-tasks/README.md#see-your-pull-requests) | Adds the **PRs** panel, with the open pull requests and review requests of the repo you are in. |
| <img src="assets/status.svg" width="40" alt=""> | [`status`](agent-tasks/mods/agent-tasks/status) | Reads GitHub pull requests and Linear issues for the three panels. It has no panel of its own. |
| <img src="assets/agent-tabs.svg" width="40" alt=""> | [`agent-tabs`](agent-tasks/mods/agent-tabs) | Adds the **Tasks**, **Linear** and **PRs** buttons and a settings gear to Herdr's tab bar. |
| <img src="assets/agent-settings.svg" width="40" alt=""> | [`agent-settings`](agent-tasks/README.md#change-the-agent-and-prompts) | Adds the settings dialog, where you pick the agent to start, its flags and what it is told. |

### Tasks panel

<img align="right" width="340" src="assets/tasks-panel.png" alt="The Tasks panel with one open task: its pull request, four steps, and notes">

Your agents write their plan to `.agents/tasks/` in the repo. The panel reads those files from every worktree and updates every 5 seconds.

- See the finished steps, the decisions, and what the agent left out.
- Read the question of a waiting agent, then click it to go to that agent.
- Start an agent on a task in a new tab.
- Review the diff of the branch.
- Go to the issue in the Linear panel.
- Go to the pull request in the PRs panel, where you can start an agent on its failed checks.

<br clear="all">

### Linear panel

The panel lists up to 100 open issues that are assigned to you, grouped by state, with the most urgent first in each. Fold the states you don't need or filter by text, then click one to see its details, go to its task or pull request, open it in Linear, or start an agent on it.

The panel is optional and needs a [Linear API key](agent-tasks/README.md#set-up-linear). The mods never change anything in Linear.

### PRs panel

The panel lists your open pull requests and the ones that request your review in the repo you are in, with their checks, review state and conflicts, and links to their Linear issue and task. Tabs show the ones that need you, wait for your review, or are ready to merge. Click one to see its details and open it in the browser. When its branch is checked out here, go to the agent there, or start one on its failed checks, requested changes or conflicts. It needs the [GitHub CLI](agent-tasks/README.md#see-your-pull-requests), and never changes anything on GitHub.

### Scheduled tasks

A mod of its own: [`scheduled-tasks`](scheduled-tasks/README.md) starts Claude Code on a schedule, in a Herdr terminal you can open and continue, also while Herdr is closed. Its panel shows the next and past runs. It needs macOS and has its [own install steps](scheduled-tasks/README.md#install).

## Install

You need Herdr, git, and macOS or Linux. Give this prompt to a coding agent:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/PickleBoxer/herdr-mods/tree/main/agent-tasks
Then follow "Set up your agents" in its README.md. Ask me before you change my files.
```

When the agent is done, click **Tasks** at the top right of Herdr. The panel stays empty until an agent writes its first task.

To copy the files yourself or to keep your own layout, follow the [manual steps](agent-tasks/README.md#install).

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) explains the folder structure and how to test a change. For a bug or an idea, [open an issue](https://github.com/PickleBoxer/herdr-mods/issues).

## License

[MIT](LICENSE). The Tasks panel started from `cc-tasks` in [herdr-plugins](https://github.com/digitaltracer/herdr-plugins), which is also [MIT](LICENSES/herdr-plugins.txt). The Tasks, PRs, refresh, settings and history icons are from [Lucide](https://lucide.dev), under [its license](LICENSES/lucide.txt). The Linear logo is a trademark of Linear. These mods are not made by Linear.
