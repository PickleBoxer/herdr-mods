// Which agent is on each task, and how the panels start one.
// No Herdr imports, so node can test it.

import { agentArgv } from "./agent.js";
import { checkoutAt } from "./checkouts.js";

const URGENCY = ["blocked", "done", "working"];
const LAST_TURN = 30 * 60_000;

const started = (terminal) => terminal?.argv?.join(" ")
  .match(/(Continue|for) the task in (?:(\/.*?)\/)?\.agents\/tasks\/([^/\s]+)\//);

// The start of a message for a job on a task's pull request. The regex of started finds the task in it. It has the full
// folder, because the agent can start in another checkout than the task's.
export const jobOpening = (name, task) => `${name} for the task in ${task.dir}/.`;

// Returns { slug, checkout }, or null. Checkout is null when the terminal names only the task's folder name.
export function namedTask(terminal) {
  const label = terminal?.labels?.task;
  if (label) {
    const [, checkout = null, slug = label] = label.match(/^(.*)\/\.agents\/tasks\/([^/]+)\/?$/) ?? [];
    return { slug, checkout };
  }
  const [, , checkout, slug] = started(terminal) ?? [];
  return slug ? { slug, checkout: checkout ?? null } : null;
}

// Whether the PRs panel started the agent on its task's pull request, and it is still on that task.
export function fixesPull(terminal) {
  const [, kind, , slug] = started(terminal) ?? [];
  return Boolean(kind) && kind !== "Continue" && slug === namedTask(terminal).slug;
}

function tasksAt(tasks, checkouts, agent) {
  const checkout = agent.checkout ?? checkoutAt(checkouts, agent.cwd)?.path;
  return tasks.filter((x) => x.checkout === checkout);
}

// Returns a Map of agents by the task's folder. Agents are { cwd, status, since, fixing, ... } with what namedTask
// gives, and fixing from fixesPull. A done task can count, because an agent often sets its task to done in its last
// turn.
export function agentsOn(tasks, checkouts, agents) {
  const here = (agent) => tasksAt(tasks, checkouts, agent);
  const justDone = (agent, x) => x.status === "done" && agent.status === "done" && Boolean(agent.since)
    && x.updated <= agent.since && x.updated > agent.since - LAST_TURN;
  const active = agents.filter((a) => URGENCY.includes(a.status));
  const named = new Map(active.map((a) => [a, a.slug && here(a).find((x) => x.slug === a.slug && (x.status !== "done" || a.fixing || justDone(a, x)))]));
  const claimed = new Set(named.values());
  const guess = (agent) => {
    const free = here(agent).filter((x) => !claimed.has(x)).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
    return free.find((x) => x.status === "in-progress") ?? free.find((x) => justDone(agent, x));
  };
  const found = new Map();
  for (const agent of active.toSorted((a, b) => URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status))) {
    const task = named.get(agent) || guess(agent);
    if (task && !found.has(task.dir)) found.set(task.dir, agent);
  }
  return found;
}

// Only agents that name the task, because an idle one in the same checkout is often on something else.
export function idleOn(tasks, checkouts, agents) {
  const found = new Map();
  for (const agent of agents.filter((a) => a.status === "idle" && a.slug).toSorted((a, b) => (b.since ?? 0) - (a.since ?? 0))) {
    const task = tasksAt(tasks, checkouts, agent).find((x) => x.slug === agent.slug);
    if (task && !found.has(task.dir)) found.set(task.dir, agent);
  }
  return found;
}

export const PROMPTS = [
  { id: "continueTask", name: "Continue task", opening: "Continue the task in .agents/tasks/, with its folder",
    text: "Read its todo.md first, and plan.md if there is one." },
];

// Kept apart from the text that the person can change, because the task needs it.
function setup({ steps, source, branch, onBranch }) {
  const plan = `The task has no steps yet, so write them in its todo.md before you change code.${source ? ` First read its issue, ${source}. If you can't read it, ask me what it says.` : ""} `;
  const change = `Work on the branch ${branch}. Before your first edit, switch to it, or create it from the default branch if it doesn't exist. `
    + "I allow you to create that branch, but my rules for commits stay the same. If uncommitted work is in the way, or another worktree has the branch, ask me first. ";
  return (steps?.length === 0 ? plan : "") + (branch && !onBranch ? change : "");
}

// Returns the arguments of tab.new, and also labels and text, the end of task that the person can edit. Null without an
// agent. Known is Herdr's knownAgents(), settings is { prompts, agent, args }, and issue is the task's one in Linear.
export function startTab(task, known, settings = {}, issue = null) {
  const argv = agentArgv(known, settings);
  if (!argv) return null;
  const text = settings.prompts?.continueTask ?? PROMPTS[0].text;
  return {
    name: task.title, folder: task.checkout, argv, text,
    labels: { task: task.dir, ...(issue && { issue: issue.uuid }) },
    task: `Continue the task in .agents/tasks/${task.slug}/. ${setup(task)}${text}`,
  };
}
