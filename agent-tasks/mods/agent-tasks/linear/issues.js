// Sorts and filters Linear issues for the Linear panel, and finds the agent on one.
// No Herdr imports, so `node --test agent-tasks/tests/linear/issues.test.mjs` can run it.

import { mostUrgent } from "../shared/agent.js";
import { isIssue } from "../shared/issues.js";

const TYPES = ["started", "unstarted", "triage", "backlog"];
const rank = (type) => TYPES.includes(type) ? TYPES.indexOf(type) : TYPES.length;

export const TABS = [["all", "All"], ["started", "Active"], ["unstarted", "Todo"], ["later", "Later"]];
// Later has every other type, so an unknown one still shows in a tab.
export const inTab = ({ type }, tab) => tab === "all" || (tab === "later" ? !["started", "unstarted"].includes(type) : type === tab);

// Started states first and backlog last, each state together, in each the most urgent first. Priority 0 is none.
export function sorted(issues) {
  const states = new Map();
  for (const issue of issues.toSorted((a, b) => rank(a.type) - rank(b.type) || (a.priority || 5) - (b.priority || 5)))
    states.set(issue.state, [...(states.get(issue.state) ?? []), issue]);
  return [...states.values()].flat();
}

// The tab's issues with every word of the text in their key, title or state.
export function filtered(issues, tab, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return sorted(issues).filter((x) => inTab(x, tab)
    && words.every((word) => `${x.id} ${x.title} ${x.state}`.toLowerCase().includes(word)));
}

// The issue whose details show: the picked one, by its UUID, else the first. None when the person closed them (null).
export const shownIssue = (list, picked) => picked === null ? null : list.find((x) => x.uuid === picked) ?? list[0] ?? null;

// The agent on an issue, or null. Agents are { address, status, since, issue }, with issue the terminal's "issue" label:
// a UUID, or a key when it started before the UUID.
export const issueAgent = (issue, agents) => mostUrgent(agents.filter((a) => isIssue(issue, a.issue)));
