// What an agent can do on a pull request, for the PRs panel and the board: its checkout, task, agent and jobs.

import { agents, checking, exec, panes, shared, spaces, terminals } from "herdr";
import { activeSpace, visible } from "./herdr.js";
import { pullIssue } from "./issues.js";
import { CHECKOUTS, agentIn, agentOn, checkoutOf, parseCheckouts, parseRepos, pullTask, spaceOf, workplaceOf } from "./pull-checkouts.js";
import { jobTab, jobsFor } from "./pull-jobs.js";
import { listed } from "./pulls.js";
import { isDue } from "./show.js";
import { startAgent } from "./start-agent.js";
import { agentsOn } from "./task-agents.js";

function here() {
  const all = spaces(), on = activeSpace()?.machine ?? null;
  const spaceOfTab = new Map(all.filter((s) => s.machine === on).flatMap((s) => s.tabs.map((x) => [x.id, s.id])));
  const folders = panes().filter((p) => p.cwd && spaceOfTab.has(p.tab))
    .map((p) => ({ pane: p.pane, cwd: p.cwd, space: spaceOfTab.get(p.tab) }));
  return { on, folders };
}

// Leaves out the agents without a pane, such as helpers, because they have no folder here.
function agentsHere() {
  const { folders } = here(), terms = new Map(terminals().map((x) => [x.address, x]));
  return agents().flatMap((a) => {
    const cwd = folders.find((f) => f.pane === a.pane)?.cwd;
    if (!cwd) return [];
    const { task = null, pull = null } = terms.get(a.address)?.labels ?? {};
    return [{ address: a.address, status: a.status, since: a.since, cwd, task, pull }];
  });
}

export class PullWork {
  // Poll is in milliseconds. Tasks is the panel's FolderTasks.
  constructor(panel, poll, tasks) {
    this.panel = panel;
    this.poll = poll;
    this.tasks = tasks;
    this.checkouts = [];
    this.repos = {}; // From parseRepos. Null when they can't be read.
    this.readAt = 0;
  }

  // The focused folder isn't always a pane's, such as in a space without one.
  wanted() {
    const { on, folders } = here(), data = shared("status.pulls");
    return JSON.stringify([on, [...new Set([...folders.map((f) => f.cwd), ...(data?.on === on ? [data.cwd] : [])])].sort()]);
  }

  // None when the focused terminal is on another machine than its space.
  reposHere(data) { return !data || data.on === here().on ? this.repos && this.repos[data?.cwd] : []; }

  // For a panel's render.
  follow(cx) { if (visible(this.panel) && isDue(this.wanted(), this.want, this.readAt, this.poll)) this.read(cx); }

  read(cx) {
    if (checking() || !visible(this.panel) || !listed(shared("status.pulls")).length) return;
    const want = this.wanted(), [on, folders] = JSON.parse(want);
    if (this.reading === want) return;
    if (on !== this.on) { this.on = on; this.checkouts = []; this.repos = {}; }
    this.reading = this.want = want;
    this.readAt = Date.now();
    cx.spawn(async (cx) => {
      // Runs in the home folder, because a pane's folder can be gone.
      const r = folders.length ? await exec("sh", ["-c", CHECKOUTS, "sh", ...folders], { on }).catch(() => null) : { code: 0, stdout: "" };
      if (this.reading === want) this.reading = null;
      if (this.want !== want) return;
      const ok = r?.code === 0, data = shared("status.pulls");
      // After a failed read, the last ones are the best guess.
      if (!ok && this.repos?.[data?.cwd]) return;
      const checkouts = ok ? parseCheckouts(r.stdout) : this.checkouts, repos = ok ? parseRepos(r.stdout) : null;
      if (JSON.stringify([checkouts, repos]) === JSON.stringify([this.checkouts, this.repos])) return;
      this.checkouts = checkouts;
      this.repos = repos;
      cx.notify();
    });
  }

  // Place is where a new agent starts, or null.
  of(pull) {
    const all = agentsHere(), tasks = this.tasks.list() ?? [], task = pullTask(pull, tasks);
    const onTask = task && agentsOn(tasks, this.tasks.checkouts, all).get(task.dir);
    const agent = agentOn(pull, checkoutOf(pull, this.checkouts), this.checkouts, all, onTask), place = workplaceOf(pull, this.checkouts);
    return { task, agent, place, jobs: place ? jobsFor(pull, [agent, onTask, agentIn(place, this.checkouts, all)], place) : [] };
  }

  // Not in an idle agent, because that one can still be full of other work.
  start(view, cx, job, pull, { place, task }) {
    const { on, folders } = here(), space = spaceOf(place, this.checkouts, folders) ?? activeSpace()?.id;
    const issue = () => pullIssue(pull, shared("status.linear"))?.issue;
    startAgent(view, cx, { space, on }, (known, settings) => jobTab(job, pull, place, known, settings, issue(), task));
  }
}
