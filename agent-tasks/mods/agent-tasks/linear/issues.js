// Sorts and filters Linear issues for the Linear panel, and starts an agent on one.
// No Herdr imports, so `node --test agent-tasks/tests/linear/issues.test.mjs` can run it.

import { agentArgv, mostUrgent } from "../shared/agent.js";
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

// The messages the settings dialog can change, by id. The opening line stays, so it always names the issue. {url} in
// the text becomes the issue's address.
export const PROMPTS = [{
  id: "startIssue", name: "Linear issue", opening: "Work on Linear issue, with its key, title and address",
  text: "If .agents/tasks/ has a folder for this issue, continue it. Else read the issue in Linear first. If you can't read it, "
    + "ask me what it says before you change code.",
}];

// The tab.new arguments that start an agent on an issue. Null without an agent. `known` is Herdr's knownAgents(),
// `settings` what the status mod shares: { prompts, agent, args }. Text is the end of task that the person can edit
// first, and labels are the terminal's labels. Neither is an argument.
export function startTab(issue, folder, known, settings = {}) {
  const argv = agentArgv(known, settings);
  if (!argv) return null;
  const text = (settings.prompts?.startIssue ?? PROMPTS[0].text).replaceAll("{url}", () => issue.url);
  return {
    name: `${issue.id} ${issue.title}`, folder, argv, text, labels: { issue: issue.uuid },
    task: `Work on Linear issue ${issue.id}: ${issue.title}\n${issue.url}\n\n${text}`,
  };
}

// The issue an agent's terminal names, as { issue, by }, or null: by its "issue" label, a UUID, or by the "message"
// startTab started it with, a key. Labels of agents that started before the UUID are keys too.
export function namedIssue(terminal) {
  if (terminal?.labels?.issue) return { issue: terminal.labels.issue, by: "label" };
  const issue = terminal?.argv?.join(" ").match(/Work on Linear issue ([A-Z][A-Z0-9]*-\d+): /)?.[1];
  return issue ? { issue, by: "message" } : null;
}

// The agent on an issue, or null, a labelled one first. Agents are { address, status, since } with what namedIssue gives.
export function issueAgent(issue, agents) {
  const on = agents.filter((a) => isIssue(issue, a.issue));
  return mostUrgent(on.filter((a) => a.by === "label")) ?? mostUrgent(on);
}
