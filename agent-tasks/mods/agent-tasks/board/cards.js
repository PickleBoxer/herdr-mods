// Joins the agents, Linear issues and pull requests of the same work into cards, and sorts them into the board's columns.
// No Herdr imports, so node can test it.
//
// A card is { issue, pulls, agents, task }. Issue can be null. Task is the folder of the first agent's task, or null. Agents are the active ones, else the last idle one.

import { isIssue, issueByKey, keysIn, kindOf, listedIssue, pullIssue } from "../shared/issues.js";
import { inTab, pullId, wantsPr } from "../shared/pulls.js";
import { agentsOn, idleOn } from "../shared/task-agents.js";
import { sourceKey } from "../shared/task-files.js";

const URGENCY = ["blocked", "done", "working"];
const isActive = (agent) => URGENCY.includes(agent.status);

const COLUMNS = [["needs", "Needs you", "blocked"], ["progress", "In progress", "working"], ["review", "In review", "done"], ["todo", "Todo", "dim"]];

// Drops the status glyph that agents put before their title.
const clean = (title) => (title ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();

// An unnamed tab is called by its number, or after its program.
export function agentTitle({ name, tab, title, program }) {
  const named = tab && !/^\d+$/.test(tab) && tab !== program?.name;
  return name || (named ? tab : clean(title)) || program?.name || "Agent";
}

export const cardTitle = ({ issue, pulls, agents }) => issue?.title ?? pulls[0]?.title ?? agentTitle(agents[0]);

// The agent decides, then the pull requests, then the issue. Null for a backlog issue, which has no card on its own.
function columnOf({ issue, pulls, agents }) {
  if (agents.some((a) => ["blocked", "done"].includes(a.status))) return "needs";
  if (agents.some((a) => a.status === "working")) return "progress";
  if (pulls.length) return pulls.every((x) => x.draft) ? "progress" : "review";
  return { active: "progress", blocked: "progress", review: "review", todo: "todo" }[kindOf(issue)] ?? null;
}

// Agents first, the most urgent and last changed one before the others, then pull requests with something to fix, then
// blocked issues last, then by priority, where 0 is none.
const order = ({ issue, pulls, agents: [agent] }) => [
  agent && isActive(agent) ? URGENCY.indexOf(agent.status) : URGENCY.length, agent && isActive(agent) ? -(agent.since ?? 0) : 0,
  pulls.some((x) => inTab(x, "needs")) ? 0 : 1, issue && kindOf(issue) === "blocked" ? 1 : 0, issue?.priority || 5];
const byOrder = (a, b) => { const [x, y] = [order(a), order(b)]; return x.map((n, i) => n - y[i]).find(Boolean) ?? 0; };

// Agents are those of allAgents(), linear is shared("status.linear"), pulls are from listed in shared/pulls.js. Tasks
// and checkouts are those of the focused folder, on machine on.
export function cardsOf({ agents, linear, pulls, tasks, checkouts, on }) {
  const cards = [], here = agents.filter((a) => a.on === on);
  const add = (issue) => { const card = { issue, pulls: [], agents: [], task: null }; cards.push(card); return card; };
  const ofIssue = (found) => {
    // A link has its own copy of the issue.
    const issue = issueByKey(linear, found.uuid ?? found.id) ?? found;
    return cards.find((c) => c.issue && isIssue(c.issue, issue.uuid ?? issue.id)) ?? add(issue);
  };
  const ofPull = (pull) => {
    const known = cards.find((c) => c.pulls.includes(pull));
    if (known) return known;
    const issue = pullIssue(pull, linear)?.issue, card = issue ? ofIssue(issue) : add(null);
    card.pulls.push(pull);
    return card;
  };

  for (const issue of linear?.issues ?? []) if (kindOf(issue) !== "later") ofIssue(issue);
  for (const pull of pulls) if (!pull.requested) ofPull(pull);

  const onTask = new Map([...idleOn(tasks, here), ...agentsOn(tasks, checkouts, here)].map(([dir, agent]) => [agent.address, tasks.find((x) => x.dir === dir)]));
  // What the agent was started on, then its task, then the branch in its folder. Two repos can have the same branch, so
  // that counts only for one pull request.
  const find = (agent) => {
    const task = onTask.get(agent.address), branch = task?.ownBranch ? task.branch : agent.branch;
    const same = wantsPr({ branch }) ? pulls.filter((x) => !x.requested && x.branch === branch) : [];
    const labelled = agent.pull && pulls.find((x) => pullId(x.url) === agent.pull);
    const issue = (key) => key ? issueByKey(linear, key) : null;
    const first = issue(agent.issue);
    if (first) return ofIssue(first);
    if (labelled) return ofPull(labelled);
    const second = issue(sourceKey(task?.source ?? null));
    if (second) return ofIssue(second);
    if (same.length === 1) return ofPull(same[0]);
    const third = keysIn(branch).map(issue).find(Boolean);
    return third ? ofIssue(third) : null;
  };
  const join = (card, agent) => {
    card.agents.push(agent);
    card.task ??= onTask.get(agent.address)?.dir ?? null;
  };
  const latest = (a, b) => (b.since ?? 0) - (a.since ?? 0);
  for (const agent of agents.filter(isActive).toSorted((a, b) => URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status) || latest(a, b)))
    join(find(agent) ?? add(null), agent);
  // An idle agent makes no card, but shows on one without an active agent.
  for (const agent of agents.filter((a) => !isActive(a)).toSorted(latest)) {
    const before = cards.length, card = find(agent);
    if (cards.length > before) cards.length = before;
    else if (card && !card.agents.length) join(card, agent);
  }
  return cards;
}

export const columns = (cards) => COLUMNS.map(([id, name, color]) => ({ id, name, color, cards: cards.filter((c) => columnOf(c) === id).toSorted(byOrder) }));

// The panel with a card's details and what to pick there, or null. The Linear panel lists only your open issues.
export function detailsOf({ issue, pulls, task }, linear) {
  const listed = issue && listedIssue(linear, issue.uuid ?? issue.id);
  if (listed) return { panel: "linear", pick: listed.uuid };
  if (pulls.length) return { panel: "pulls", pick: pulls[0].url };
  return task ? { panel: "tasks", pick: task } : null;
}

// Whether a card offers to start an agent on its issue. With an agent or a pull request, the panels have the buttons.
export const canBegin = ({ issue, pulls, agents }) => Boolean(issue) && !pulls.length && !agents.length && ["active", "todo"].includes(kindOf(issue));
