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

// The messages the settings dialog can change, by id. The opening line stays, so it always names the issue. {url} in
// the text becomes the issue's address.
export const PROMPTS = [{
  id: "startIssue", name: "Linear issue", opening: "Work on Linear issue, with its key, title and address",
  text: "If .agents/tasks/ has a folder for this issue, continue it. Else read the issue in Linear first. If you can't read it, "
    + "ask me what it says before you change code.",
}];

// The agent to start and its argv: the person's choice when it's installed, else Claude Code, else the agent started
// most. Undefined without one. Args has the flags by agent. The same in all three panels, because a mod can't import
// files of another one.
function agentArgv(known, { agent, args = {} }) {
  const installed = known.filter((a) => a.installed);
  const pick = installed.find((a) => a.key === agent) ?? installed.find((a) => a.key === "claude") ?? installed[0];
  return pick && [...pick.run, ...(args[pick.key] ?? [])];
}

// The tab.new arguments that start an agent on an issue. Null without an agent. `known` is Herdr's knownAgents(),
// `settings` what the status mod shares: { prompts, agent, args }. Text is the end of task that the person can edit
// first, and not an argument.
export function startTab(issue, folder, known, settings = {}) {
  const argv = agentArgv(known, settings);
  if (!argv) return null;
  const text = (settings.prompts?.startIssue ?? PROMPTS[0].text).replaceAll("{url}", () => issue.url);
  return {
    name: `${issue.id} ${issue.title}`, folder, argv, text,
    task: `Work on Linear issue ${issue.id}: ${issue.title}\n${issue.url}\n\n${text}`,
  };
}
