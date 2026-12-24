// Which agent the Tasks panel shows on each task, what it asks, and how the panel starts one.
// No Herdr imports, so `node --test agent-tasks/tests/tasks/agents.test.mjs` can run it.

import { FIX_CI, RESOLVE_CONFLICTS, agentArgv, pullId } from "../shared/agent.js";
import { checkoutAt } from "../shared/checkouts.js";

const URGENCY = ["blocked", "done", "working"];
const LAST_TURN = 30 * 60_000;

// The task an agent's terminal names, as { slug, checkout, by }, or null. By is how: "label" for its "task" label, the
// task's full folder, set by the Claude Code hook (hooks/herdr-task.sh) or by the agent, else "message" for the one
// startTab started it with. Checkout is null for a message, and for a label with only the folder's name.
export function namedTask(terminal) {
  const label = terminal?.labels?.task;
  if (label) {
    const [, checkout = null, slug = label] = label.match(/^(.*)\/\.agents\/tasks\/([^/]+)\/?$/) ?? [];
    return { slug, checkout, by: "label" };
  }
  const slug = started(terminal)?.[2];
  return slug ? { slug, checkout: null, by: "message" } : null;
}
const started = (terminal) => terminal?.argv?.join(" ").match(/(Continue|Fix CI for|Resolve conflicts for) the task in \.agents\/tasks\/([^/\s]+)\//);

// Whether startTab started the agent on the task's pull request, for one of taskJobs, and it is still on that task.
export function fixesPull(terminal) {
  const [, kind, slug] = started(terminal) ?? [];
  return Boolean(kind) && kind !== "Continue" && slug === namedTask(terminal).slug;
}

// The agent to show on each task, by the task's folder, with by: "label", "message", or "folder" for a guess. Agents are
// { cwd, status, since, fixing, ... } with what namedTask gives, and fixing from fixesPull. An agent is on the task it
// names, in the checkout its label names, else in the one its folder is in. Without one it is on the task in progress
// there that changed last, but not on one that another agent names. A finished agent often set its task to done in its
// last turn, so a done task counts when it changed shortly before the agent finished. It also counts for an agent that
// works on its pull request.
export function agentsOn(tasks, checkouts, agents) {
  const here = (agent) => { const c = agent.checkout ?? checkoutAt(checkouts, agent.cwd)?.path; return tasks.filter((x) => x.checkout === c); };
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
    const own = named.get(agent), task = own || guess(agent);
    if (task && !found.has(task.dir)) found.set(task.dir, { ...agent, by: own ? agent.by : "folder" });
  }
  return found;
}

// The messages the settings dialog can change, by id. The opening line stays, because namedTask and fixesPull find the
// task in it. {url} in the texts for a pull request becomes the pull request's address.
export const PROMPTS = [
  { id: "continueTask", name: "Continue task", opening: "Continue the task in .agents/tasks/, with its folder",
    text: "Read its todo.md first, and plan.md if there is one." },
  FIX_CI,
  RESOLVE_CONFLICTS,
];
const textOf = (id, changed) => changed[id] ?? PROMPTS.find((x) => x.id === id).text;

// What a new agent must know of a task's state: that it has no steps yet, and that its branch isn't checked out. Not a
// part of the text that the person can change, because the task needs it.
function setup({ steps, source, branch, onBranch }) {
  const plan = `The task has no steps yet, so write them in its todo.md before you change code.${source ? ` First read its issue, ${source}. If you can't read it, ask me what it says.` : ""} `;
  const change = `Work on the branch ${branch}. Before your first edit, switch to it, or create it from the default branch if it doesn't exist. `
    + "I allow you to create that branch, but my rules for commits stay the same. If uncommitted work is in the way, or another worktree has the branch, ask me first. ";
  return (steps?.length === 0 ? plan : "") + (branch && !onBranch ? change : "");
}

// What an agent can do for a task's pull request, { url, state, conflicts, folder } as the status mod shares it: shared
// jobs. None during a rebase, because a new agent would land in the middle of it.
export const taskJobs = (task, pr) => !pr || task.rebasing ? [] : [pr.state === "failed" && FIX_CI, pr.conflicts && RESOLVE_CONFLICTS].filter(Boolean);

// Where the pull request's branch is, when it isn't the one in the task's checkout. Folder is relative to that one.
const elsewhere = ({ url, folder = "." }) => `Its branch is in the repo in ${folder === "." ? "this folder" : `"${folder}"`}. `
  + `If it isn't checked out there, switch to it with "gh pr checkout ${url}" before your first edit. `
  + "If uncommitted work is in the way, another agent may be working there or another worktree has the branch, ask me first. ";

// The tab.new arguments that start an agent on a task, or on one of taskJobs for its pull request. Null without an
// agent. `known` is Herdr's knownAgents(), `settings` what the status mod shares: { prompts, agent, args }, and issue
// the task's one in Linear, if known. Text, the end of task that the person can edit first, and labels, the terminal's
// labels, are not arguments.
export function startTab(task, known, pr = null, settings = {}, issue = null, job = FIX_CI) {
  const argv = agentArgv(known, settings), changed = settings.prompts ?? {};
  if (!argv) return null;
  const text = pr ? textOf(job.id, changed).replaceAll("{url}", () => pr.url) : textOf("continueTask", changed);
  const folder = `the task in .agents/tasks/${task.slug}/.`;
  return {
    name: pr ? `${job.name}: ${task.title}` : task.title, folder: task.checkout, argv, text,
    labels: { task: task.dir, ...(issue && { issue: issue.uuid }), ...(pr && { pull: pullId(pr.url) }) },
    task: pr ? `${job.name} for ${folder} Read its todo.md first, and plan.md if there is one. ${job.start(pr.url)} ${task.branch && !task.onBranch ? elsewhere(pr) : ""}${text}`
      : `Continue ${folder} ${setup(task)}${text}`,
  };
}

// What a waiting agent asks, from its screen: the text above its last list of numbered options with a cursor, as
// Claude Code draws them. "Do you want to proceed?" says nothing on its own, so then what it wants to run. Else null.
export function question(screen) {
  const lines = screen.split(/\r?\n/).map((l) => l.trim());
  const cursor = lines.findLastIndex((l) => /^[❯›]\s*\d+\.\s/.test(l));
  const first = lines.findLastIndex((l, i) => i <= cursor && /^([❯›]\s*)?1\.\s/.test(l));
  if (first < 0) return null;
  // The paragraph that ends at or above a line.
  const above = (at) => {
    const rule = (l) => /^[─╌━]{3,}/.test(l), text = [];
    while (at >= 0 && !lines[at]) at--;
    for (; at >= 0 && lines[at] && !rule(lines[at]); at--) text.unshift(lines[at]);
    return { text: text.join(" "), next: at };
  };
  const asked = above(first - 1);
  let text = asked.text;
  if (/^Do you want to proceed\?$/i.test(text)) {
    let at = asked.next;
    while (at >= 0 && (!lines[at] || /^╌{3,}/.test(lines[at]))) at--;
    const wants = above(at).text;
    if (wants) text = `Allow this? ${wants}`;
  }
  return text ? text.slice(0, 300) : null;
}
