// Which agent the Tasks panel shows on each task, and how it starts one.
// No Herdr imports, so `node --test agents.test.mjs` can run it.

// The deepest checkout a folder is in, because a worktree can sit inside another.
const checkoutOf = (checkouts, cwd) => checkouts.filter((c) => cwd === c || cwd?.startsWith(`${c}/`))
  .sort((a, b) => b.length - a.length)[0];

const URGENCY = ["blocked", "done", "working"];
const LAST_TURN = 30 * 60_000;

// The task folder an agent's terminal names, or null: its "task" label, set by the Claude Code hook
// (hooks/herdr-task.sh) or by the agent (hc label $HC_TERMINAL_ID task=<slug>), else the message startTab
// started it with.
export function namedTask(terminal) {
  return terminal?.labels?.task || terminal?.argv?.join(" ").match(/Continue the task in \.agents\/tasks\/([^/\s]+)\//)?.[1] || null;
}

// The agent to show on each task, by the task's folder. Agents are { cwd, status, since, slug, ... }, with
// slug from namedTask. An agent is on the task it names, in its own checkout. Without one it is on the task in
// progress there that changed last, but not on one that another agent names. A finished agent often set its
// task to done in its last turn, so a done task counts when it changed shortly before the agent finished.
export function agentsOn(tasks, checkouts, agents) {
  const here = (agent) => { const c = checkoutOf(checkouts, agent.cwd); return tasks.filter((x) => x.checkout === c); };
  const justDone = (agent, x) => x.status === "done" && agent.status === "done" && Boolean(agent.since)
    && x.updated <= agent.since && x.updated > agent.since - LAST_TURN;
  const active = agents.filter((a) => URGENCY.includes(a.status));
  const named = new Map(active.map((a) => [a, a.slug && here(a).find((x) => x.slug === a.slug && (x.status !== "done" || justDone(a, x)))]));
  const claimed = new Set(named.values());
  const guess = (agent) => {
    const free = here(agent).filter((x) => !claimed.has(x)).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
    return free.find((x) => x.status === "in-progress") ?? free.find((x) => justDone(agent, x));
  };
  const found = new Map();
  for (const agent of active.toSorted((a, b) => URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status))) {
    const task = named.get(agent) ?? guess(agent);
    if (task && !found.has(task.dir)) found.set(task.dir, agent);
  }
  return found;
}

// The tab.new arguments that start an agent on a task: Claude Code when it's installed, else the agent
// started most. Null without one. `known` is Herdr's knownAgents().
export function startTab(task, known) {
  const installed = known.filter((a) => a.installed), agent = installed.find((a) => a.key === "claude") ?? installed[0];
  return agent ? {
    name: task.title, folder: task.checkout, argv: agent.run,
    task: `Continue the task in .agents/tasks/${task.slug}/. Read its todo.md first, and plan.md if there is one.`,
  } : null;
}
