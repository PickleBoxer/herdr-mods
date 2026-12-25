// Which agent the panels start, and the one to go to.
// No Herdr imports, so node can test it.

// Known is Herdr's knownAgents(), which has the agent started most first.
export function agentToStart(known, picked) {
  const installed = known.filter((a) => a.installed);
  return installed.find((a) => a.key === picked) ?? installed.find((a) => a.key === "claude") ?? installed[0] ?? null;
}

// Args has the person's flags by agent.
export function agentArgv(known, { agent, args = {} }) {
  const pick = agentToStart(known, agent);
  return pick && [...pick.run, ...(args[pick.key] ?? [])];
}

const URGENCY = ["blocked", "done", "working", "idle"];

export const mostUrgent = (agents) => agents.toSorted((a, b) =>
  URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status) || (b.since ?? 0) - (a.since ?? 0))[0] ?? null;
