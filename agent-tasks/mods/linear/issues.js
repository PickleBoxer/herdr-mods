// Groups Linear issues for the Linear panel, and starts an agent on one.
// No Herdr imports, so `node --test issues.test.mjs` can run it.

const TYPES = ["started", "unstarted", "triage", "backlog"];
const rank = (type) => TYPES.includes(type) ? TYPES.indexOf(type) : TYPES.length;

// [{ state, issues }], started states first and backlog last, in each the most urgent first. Priority 0 is none.
export function byState(issues) {
  const groups = new Map();
  for (const issue of issues.toSorted((a, b) => rank(a.type) - rank(b.type) || (a.priority || 5) - (b.priority || 5))) {
    if (!groups.has(issue.state)) groups.set(issue.state, []);
    groups.get(issue.state).push(issue);
  }
  return [...groups].map(([state, issues]) => ({ state, issues }));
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
