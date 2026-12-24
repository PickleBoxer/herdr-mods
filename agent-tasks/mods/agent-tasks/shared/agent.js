// Which agent the panels start, and the instructions that two of them share.
// No Herdr imports, so `node --test agent-tasks/tests/shared/agent.test.mjs` can run it.

// The agent that starts, from Herdr's knownAgents(): the picked one when it's installed, else Claude Code, else the
// agent started most. Null without one.
export function agentToStart(known, picked) {
  const installed = known.filter((a) => a.installed);
  return installed.find((a) => a.key === picked) ?? installed.find((a) => a.key === "claude") ?? installed[0] ?? null;
}

// Its argv with the person's flags, or null without an agent. Args has the flags by agent.
export function agentArgv(known, { agent, args = {} }) {
  const pick = agentToStart(known, agent);
  return pick && [...pick.run, ...(args[pick.key] ?? [])];
}

const URGENCY = ["blocked", "done", "working", "idle"];

// The agent to go to when several match: the most urgent, then the last one that changed. Null without one.
export const mostUrgent = (agents) => agents.toSorted((a, b) =>
  URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status) || (b.since ?? 0) - (a.since ?? 0))[0] ?? null;

// A pull request's identity, owner/repo#number, from its address. Also the "pull" label of an agent started on it.
export function pullId(url) {
  const [, repo, number] = url.match(/([^/]+\/[^/]+)\/pull\/(\d+)/) ?? [];
  return repo ? `${repo.toLowerCase()}#${number}` : null;
}

// The Fix CI prompt of the Tasks and PRs panels. {url} becomes the pull request's address.
export const FIX_CI = {
  id: "fixCi", name: "Fix CI", opening: "Checks failed on, with the pull request's address",
  text: 'Find them with "gh pr checks {url}" and read their logs with "gh run view --log-failed". Fix only what made them fail.',
};
