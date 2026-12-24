// Which agent the Tasks panel shows on each task, what it asks, and how the panel starts one.
// No Herdr imports, so `node --test agent-tasks/tests/agent-tasks/agents.test.mjs` can run it.

// The deepest checkout a folder is in, because a worktree can sit inside another.
const checkoutOf = (checkouts, cwd) => checkouts.filter((c) => cwd === c || cwd?.startsWith(`${c}/`))
  .sort((a, b) => b.length - a.length)[0];

const URGENCY = ["blocked", "done", "working"];
const LAST_TURN = 30 * 60_000;

// The task folder an agent's terminal names, or null: its "task" label, set by the Claude Code hook
// (hooks/herdr-task.sh) or by the agent (hc label $HC_TERMINAL_ID task=<slug>), else the message startTab
// started it with.
export function namedTask(terminal) {
  return terminal?.labels?.task || started(terminal)?.[2] || null;
}
const started = (terminal) => terminal?.argv?.join(" ").match(/(Continue|Fix CI for) the task in \.agents\/tasks\/([^/\s]+)\//);

// Whether startTab started the agent to fix CI, and it is still on that task.
export function fixesCi(terminal) {
  const [, kind, slug] = started(terminal) ?? [];
  return kind === "Fix CI for" && slug === namedTask(terminal);
}

// The agent to show on each task, by the task's folder. Agents are { cwd, status, since, slug, fixing, ... },
// with slug from namedTask and fixing from fixesCi. An agent is on the task it names, in its own checkout. Without one it is on the task in
// progress there that changed last, but not on one that another agent names. A finished agent often set its
// task to done in its last turn, so a done task counts when it changed shortly before the agent finished.
// It also counts for an agent that fixes its CI.
export function agentsOn(tasks, checkouts, agents) {
  const here = (agent) => { const c = checkoutOf(checkouts, agent.cwd); return tasks.filter((x) => x.checkout === c); };
  const justDone = (agent, x) => x.status === "done" && agent.status === "done" && Boolean(agent.since)
    && x.updated <= agent.since && x.updated > agent.since - LAST_TURN;
  const active = agents.filter((a) => URGENCY.includes(a.status));
  const named = new Map(active.map((a) => [a, a.slug && here(a).find((x) => x.slug === a.slug && (x.status !== "done" || a.fixing || justDone(a, x)))]));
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

// The messages the settings dialog can change, by id. The opening line stays, because namedTask and fixesCi find the
// task in it. {url} in the Fix CI text becomes the pull request's address. The PRs panel has the same Fix CI prompt.
export const PROMPTS = [
  { id: "continueTask", name: "Continue task", opening: "Continue the task in .agents/tasks/, with its folder",
    text: "Read its todo.md first, and plan.md if there is one." },
  { id: "fixCi", name: "Fix CI", opening: "Checks failed on, with the pull request's address",
    text: 'Find them with "gh pr checks {url}" and read their logs with "gh run view --log-failed". Fix only what made them fail.' },
];
const textOf = (id, changed) => changed[id] ?? PROMPTS.find((x) => x.id === id).text;

// The agent to start and its argv: the person's choice when it's installed, else Claude Code, else the agent started
// most. Undefined without one. Args has the flags by agent. The same in all three panels, because a mod can't import
// files of another one.
function agentArgv(known, { agent, args = {} }) {
  const installed = known.filter((a) => a.installed);
  const pick = installed.find((a) => a.key === agent) ?? installed.find((a) => a.key === "claude") ?? installed[0];
  return pick && [...pick.run, ...(args[pick.key] ?? [])];
}

// The tab.new arguments that start an agent on a task, or on the failed checks of its pull request. Null without an
// agent. `known` is Herdr's knownAgents(), `settings` what the status mod shares: { prompts, agent, args }. Text is the end of task that the person can edit
// first, and not an argument.
export function startTab(task, known, pr = null, settings = {}) {
  const argv = agentArgv(known, settings), changed = settings.prompts ?? {};
  if (!argv) return null;
  const text = pr ? textOf("fixCi", changed).replaceAll("{url}", () => pr.url) : textOf("continueTask", changed);
  const folder = `the task in .agents/tasks/${task.slug}/.`;
  return {
    name: pr ? `Fix CI: ${task.title}` : task.title, folder: task.checkout, argv, text,
    task: pr ? `Fix CI for ${folder} Read its todo.md first, and plan.md if there is one. Checks failed on ${pr.url}. ${text}`
      : `Continue ${folder} ${text}`,
  };
}

// What a waiting agent asks, from its screen: the text above its last list of numbered options with a cursor, as
// Claude Code draws them. "Do you want to proceed?" says nothing on its own, so then what it wants to run. Else null.
export function question(screen) {
  const lines = screen.split(/\r?\n/).map((l) => l.trim());
  const cursor = lines.findLastIndex((l) => /^[❯›]\s*\d+\.\s/.test(l));
  const first = lines.findLastIndex((l, i) => i <= cursor && /^([❯›]\s*)?1\.\s/.test(l));
  if (first < 0) return null;
  // The paragraph that ends at or above a line.
  const above = (at) => {
    const rule = (l) => /^[─╌━]{3,}/.test(l), text = [];
    while (at >= 0 && !lines[at]) at--;
    for (; at >= 0 && lines[at] && !rule(lines[at]); at--) text.unshift(lines[at]);
    return { text: text.join(" "), next: at };
  };
  const asked = above(first - 1);
  let text = asked.text;
  if (/^Do you want to proceed\?$/i.test(text)) {
    let at = asked.next;
    while (at >= 0 && (!lines[at] || /^╌{3,}/.test(lines[at]))) at--;
    const wants = above(at).text;
    if (wants) text = `Allow this? ${wants}`;
  }
  return text ? text.slice(0, 300) : null;
}
