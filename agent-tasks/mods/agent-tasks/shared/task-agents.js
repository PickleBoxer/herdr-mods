// Which agent is on each task, and how the panels start one.
// No Herdr imports, so node can test it.

import { agentArgv } from "./agent.js";
import { checkoutAt } from "./checkouts.js";
import { wantsPr } from "./pulls.js";

const URGENCY = ["blocked", "done", "working"];
const LAST_TURN = 30 * 60_000;

// An agent often finishes its task in its last turn.
const justDone = (agent, x) => agent.status === "done" && Boolean(agent.since) && x.updated <= agent.since && x.updated > agent.since - LAST_TURN;

// The unfinished task whose "Branch:" is checked out where the agent is. Null when several have it.
function branchTask(tasks, checkouts, agent) {
  const branch = checkoutAt(checkouts, agent.cwd)?.branch;
  const found = wantsPr({ branch }) ? tasks.filter((x) => x.ownBranch && x.branch === branch && x.status !== "done") : [];
  return found.length === 1 ? found[0] : null;
}

// Returns a Map of agents by the task's folder. Agents are { cwd, status, since, task, pull, ... }, with task and pull
// the terminal's labels. A label decides alone, also when its task is gone. A done task counts when the agent just
// finished it or works on its pull request.
export function agentsOn(tasks, checkouts, agents) {
  const found = new Map();
  const active = agents.filter((a) => URGENCY.includes(a.status))
    .sort((a, b) => Boolean(b.task) - Boolean(a.task) || URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status));
  for (const agent of active) {
    const task = agent.task ? tasks.find((x) => x.dir === agent.task && (x.status !== "done" || agent.pull || justDone(agent, x)))
      : branchTask(tasks, checkouts, agent);
    if (task && !found.has(task.dir)) found.set(task.dir, agent);
  }
  return found;
}

// Only agents with the task's label, because an idle one on its branch is often on something else.
export function idleOn(tasks, agents) {
  const found = new Map();
  for (const agent of agents.filter((a) => a.status === "idle" && a.task).toSorted((a, b) => (b.since ?? 0) - (a.since ?? 0)))
    if (!found.has(agent.task) && tasks.some((x) => x.dir === agent.task)) found.set(agent.task, agent);
  return found;
}

export const PROMPTS = [
  { id: "continueTask", name: "Continue task", opening: "Continue the task in .agents/tasks/, with its folder",
    text: "Read its todo.md first, and plan.md if there is one." },
];

// Kept apart from the text that the person can change, because the task needs it.
function setup({ steps, source, branch, onBranch, place }) {
  const plan = `The task has no steps yet, so write them in its todo.md before you change code.${source ? ` First read its issue, ${source}. If you can't read it, ask me what it says.` : ""} `;
  const change = `Work on the branch ${branch}. Before your first edit, switch to it, or create it from the default branch if it doesn't exist. `
    + "I allow you to create that branch, but my rules for commits stay the same. If uncommitted work is in the way, or another worktree has the branch, ask me first. ";
  return (steps?.length === 0 ? plan : "") + (branch && !onBranch && !place ? change : "");
}

// The text of the button that starts an agent on a task.
export const startLabel = (task) => task.status === "in-progress" ? "Continue" : "Start agent";

// Where an agent on the task starts: where its branch is checked out, else where its folder is.
export const startFolder = (task) => task.place ?? task.checkout;

// Returns the arguments of tab.new, and also labels, button, the start dialog's text for it, and text, the end of task
// that the person can edit. Null without an agent. Known is Herdr's knownAgents(), settings is { prompts, agent, args }, and issue is the task's one in Linear.
export function startTab(task, known, settings = {}, issue = null) {
  const argv = agentArgv(known, settings);
  if (!argv) return null;
  const text = settings.prompts?.continueTask ?? PROMPTS[0].text;
  return {
    name: task.title, folder: startFolder(task), argv, text, button: startLabel(task),
    labels: { task: task.dir, ...(issue && { issue: issue.uuid }) },
    task: `Continue the task in ${task.place ? task.dir : `.agents/tasks/${task.slug}`}/. ${setup(task)}${text}`,
  };
}
