// Sorts and filters Linear issues for the Linear panel, and starts an agent on one.
// No Herdr imports, so `node --test agent-tasks/tests/linear/issues.test.mjs` can run it.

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

// The issue whose details show: the picked one, else the first. None when the person closed them (null).
export const shownIssue = (list, picked) => picked === null ? null : list.find((x) => x.id === picked) ?? list[0] ?? null;

// How long ago a time in ms was: "just now", "5m ago", "3h ago".
export function ago(ms, now = Date.now()) {
  const m = Math.floor((now - ms) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
}

// The tab.new arguments that start an agent on an issue: Claude Code when it's installed, else the agent started
// most. Null without one. `known` is Herdr's knownAgents().
export function startTab(issue, folder, known) {
  const installed = known.filter((a) => a.installed), agent = installed.find((a) => a.key === "claude") ?? installed[0];
  if (!agent) return null;
  return {
    name: `${issue.id} ${issue.title}`, folder, argv: agent.run,
    task: `Work on Linear issue ${issue.id}: ${issue.title}\n${issue.url}\n\nIf .agents/tasks/ has a folder for this issue, `
      + "continue it. Else read the issue in Linear first. If you can't read it, ask me what it says before you change code.",
  };
}
