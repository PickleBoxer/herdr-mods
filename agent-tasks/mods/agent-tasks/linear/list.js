// Sorts and filters Linear issues for the Linear panel, and finds the pull request and the agent of one.
// No Herdr imports, so node can test it.

import { mostUrgent } from "../shared/agent.js";
import { isIssue, pullIssue } from "../shared/issues.js";
import { pullId, status } from "../shared/pulls.js";
import { agentsOn, idleOn } from "../shared/task-agents.js";
import { sourceKey } from "../shared/task-files.js";

export function kindOf({ state, type }) {
  if (type === "started") return /block/i.test(state) ? "blocked" : /review/i.test(state) ? "review" : "active";
  return type === "unstarted" ? "todo" : "later";
}

const APP_COLORS = {
  "#bec2c8": "#959597", "#e2e2e2": "#959597", "#95a2b3": "#959597", "#f2c94c": "#f0bf00", "#4cb782": "#41ba56", "#26b5ce": "#00b8cc",
  "#eb5757": "#f34e52", "#fc7840": "#f88a3e",
};

// Shared state outlives an update, so an issue can miss its color until the next read.
export const stateColor = ({ color }) => APP_COLORS[color?.toLowerCase()] ?? color ?? "#959597";

// Those with something to do now start unfolded.
export const startsOpen = (issue) => ["active", "review", "todo"].includes(kindOf(issue));

const KINDS = ["active", "review", "blocked", "todo", "later"], LATER = ["triage", "backlog"];
const rank = (issue) => KINDS.indexOf(kindOf(issue)) * 10 + (LATER.includes(issue.type) ? LATER.indexOf(issue.type) : LATER.length);

// Priority 0 is none.
export function sorted(issues) {
  const states = new Map();
  for (const issue of issues.toSorted((a, b) => rank(a) - rank(b) || (a.priority || 5) - (b.priority || 5)))
    states.set(issue.state, [...(states.get(issue.state) ?? []), issue]);
  return [...states.values()].flat();
}

export function filtered(issues, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return sorted(issues).filter((x) => words.every((word) => `${x.id} ${x.title} ${x.state}`.toLowerCase().includes(word)));
}

// Folds has the states that the person unfolded (true) or folded (false).
export function grouped(list, folds, text) {
  const groups = new Map();
  for (const x of list) groups.set(x.state, [...(groups.get(x.state) ?? []), x]);
  return [...groups].map(([state, issues]) => ({ state, open: Boolean(text.trim()) || (folds.get(state) ?? startsOpen(issues[0])), issues }));
}

export const shownIssue = (groups, picked) => picked === null ? null
  : groups.flatMap((g) => g.issues).find((x) => x.uuid === picked) ?? groups.find((g) => g.open)?.issues[0] ?? null;

// Pulls are the open ones, from listed in shared/pulls.js.
export function issuePull(issue, pulls, data) {
  const links = (data?.attached ?? []).filter((x) => isIssue(x.issue, issue.id));
  const open = pulls.find((x) => links.some((link) => link.pull === pullId(x.url)))
    ?? pulls.find((x) => isIssue(pullIssue(x, data)?.issue ?? {}, issue.id));
  if (open) return { name: `${open.repo}#${open.number}`, url: open.url };
  // Links that were saved before an update have no address.
  const link = links.find((x) => x.url);
  return link ? { name: link.pull, url: link.url } : null;
}

// Returns { url, name, number, text, color }, or null. Text is null when the PRs panel doesn't list the pull request,
// such as a merged one.
export function pullMark(issue, pulls, data) {
  const pull = issuePull(issue, pulls, data), open = pulls.find((x) => x.url === pull?.url), [text, color] = open ? status(open) : [null, "dim"];
  return pull && { ...pull, number: `#${pull.name.split("#")[1]}`, text, color };
}

// The agents on tasks, each as { key, agent }, with key the issue that the task names.
export function taskAgents(tasks, checkouts, agents) {
  const active = agentsOn(tasks, checkouts, agents), idle = idleOn(tasks, agents);
  return tasks.map(({ dir, source }) => ({ key: sourceKey(source), agent: active.get(dir) ?? idle.get(dir) })).filter((x) => x.agent);
}

// Agents have the terminal's "issue" label as issue. OnTasks is from taskAgents.
export const issueAgent = (issue, agents, onTasks = []) => mostUrgent([
  ...agents.filter((a) => isIssue(issue, a.issue)), ...onTasks.filter((x) => isIssue(issue, x.key)).map((x) => x.agent)]);
