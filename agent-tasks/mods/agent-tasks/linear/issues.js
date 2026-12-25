// Sorts and filters Linear issues for the Linear panel, and finds the pull request and the agent of one.
// No Herdr imports, so `node --test agent-tasks/tests/linear/issues.test.mjs` can run it.

import { mostUrgent } from "../shared/agent.js";
import { isIssue, pullIssue } from "../shared/issues.js";
import { pullId, status } from "../shared/pulls.js";

// What a state means here. Linear has no type for in review or blocked, so those go by the state's name.
export function kindOf({ state, type }) {
  if (type === "started") return /block/i.test(state) ? "blocked" : /review/i.test(state) ? "review" : "active";
  return type === "unstarted" ? "todo" : "later";
}

// Linear's API still has the old standard colors. Its app shows these instead, here as in its dark theme.
const APP_COLORS = {
  "#bec2c8": "#959597", "#e2e2e2": "#959597", "#95a2b3": "#959597", "#f2c94c": "#f0bf00", "#4cb782": "#41ba56", "#26b5ce": "#00b8cc",
  "#eb5757": "#f34e52", "#fc7840": "#f88a3e",
};

// A state's color as Linear's app shows it. Shared state outlives an update, so an issue can miss it until the next read.
export const stateColor = ({ color }) => APP_COLORS[color?.toLowerCase()] ?? color ?? "#959597";

// Those with something to do now start unfolded.
export const startsOpen = (issue) => ["active", "review", "todo"].includes(kindOf(issue));

const KINDS = ["active", "review", "blocked", "todo", "later"], LATER = ["triage", "backlog"];
const rank = (issue) => KINDS.indexOf(kindOf(issue)) * 10 + (LATER.includes(issue.type) ? LATER.indexOf(issue.type) : LATER.length);

// By kind, with backlog and unknown types last, each state together, in each the most urgent first. Priority 0 is none.
export function sorted(issues) {
  const states = new Map();
  for (const issue of issues.toSorted((a, b) => rank(a) - rank(b) || (a.priority || 5) - (b.priority || 5)))
    states.set(issue.state, [...(states.get(issue.state) ?? []), issue]);
  return [...states.values()].flat();
}

// The issues with every word of the text in their key, title or state.
export function filtered(issues, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return sorted(issues).filter((x) => words.every((word) => `${x.id} ${x.title} ${x.state}`.toLowerCase().includes(word)));
}

// Sorted issues as { state, open, issues }, one for each state. Folds has the states that the person unfolded (true) or
// folded (false). With a filter text all are open, so no match hides.
export function grouped(list, folds, text) {
  const groups = new Map();
  for (const x of list) groups.set(x.state, [...(groups.get(x.state) ?? []), x]);
  return [...groups].map(([state, issues]) => ({ state, open: Boolean(text.trim()) || (folds.get(state) ?? startsOpen(issues[0])), issues }));
}

// The issue whose details show: the picked one, by its UUID, else the first unfolded one. None when the person closed them
// (null).
export const shownIssue = (groups, picked) => picked === null ? null
  : groups.flatMap((g) => g.issues).find((x) => x.uuid === picked) ?? groups.find((g) => g.open)?.issues[0] ?? null;

// An issue's pull request as { name, url }, or null: an open one that Linear links to it, else an open one with its key,
// else any that Linear links, such as a merged one. Pulls are the open ones, from listed in shared/pulls.js.
export function issuePull(issue, pulls, data) {
  const links = (data?.attached ?? []).filter((x) => isIssue(x.issue, issue.id));
  const open = pulls.find((x) => links.some((link) => link.pull === pullId(x.url)))
    ?? pulls.find((x) => isIssue(pullIssue(x, data)?.issue ?? {}, issue.id));
  if (open) return { name: `${open.repo}#${open.number}`, url: open.url };
  // Links that were saved before an update have no address.
  const link = links.find((x) => x.url);
  return link ? { name: link.pull, url: link.url } : null;
}

// An issue's pull request as { url, name, number, text, color }, or null, with the status that the PRs panel shows. Text is
// null when that doesn't list it, such as a merged one. Pulls are the open ones, from listed in shared/pulls.js.
export function pullMark(issue, pulls, data) {
  const pull = issuePull(issue, pulls, data), open = pulls.find((x) => x.url === pull?.url), [text, color] = open ? status(open) : [null, "dim"];
  return pull && { ...pull, number: `#${pull.name.split("#")[1]}`, text, color };
}

// The agent on an issue, or null. Agents are { address, status, since, issue }, with issue the terminal's "issue" label:
// a UUID, or a key when it started before the UUID.
export const issueAgent = (issue, agents) => mostUrgent(agents.filter((a) => isIssue(issue, a.issue)));
