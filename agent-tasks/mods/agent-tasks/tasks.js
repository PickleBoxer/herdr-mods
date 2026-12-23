// Reads agents' task folders for the Tasks panel. Agents write them (pickle's references/task-folder.md
// defines the format); the panel reads them and can move a done task to the Trash. They live in <repo>/.agents/tasks/<slug>/, in every worktree, kept out of git:
//   todo.md    title, "Status:", "Source:", the steps (checkboxes or "## Task N" blocks), and "## Notes":
//              "Decision:", "Assumption:" and "Not done:" lines
//   plan.md    optional: Overview (the goal), Architecture Decisions, Open Questions, Risks
//
//   SCRIPT         shell script that prints the files of every worktree, run by main.js every 5 s while shown
//   TRASH          shell script that moves the folder $1 to the Trash (macOS, or gio on Linux)
//   CHANGES        shell script that counts a branch's commits and changed lines, run every 30 s for unfolded tasks
//   DIFF           shell script that shows the same changes in git's pager
//   parseChanges   CHANGES' output
//   diffTab        the tab.new arguments that run DIFF
//   PR             gh arguments that print a branch's pull request, run every 3 min for unfolded tasks
//   parsePr        PR's output
//   parseOutput    SCRIPT's output as tasks: this checkout's first, the branch's own task before the others
//   byStatus       tasks in progress first, then open, then done
//   parseCheckouts    the folders of all worktrees in SCRIPT's output
//   agentsOn       which agent to show on each task
//   namedTask      the task an agent's terminal says it is on
//   startTab       the tab.new arguments that start an agent on a task
//   parseSource    a "Source:" value as its name and web address
//   parseTodo, parsePlan    one file each
//
// No Herdr imports, so `node --test tasks.test.mjs` can run it.

// Records start with \x1e and a letter: C current checkout, W checkout, B its branch, T todo.md, M when it was last changed, P plan.md.
export const SCRIPT = String.raw`
top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 3
printf '\036C%s\n' "$top"
git worktree list --porcelain | while IFS= read -r line; do
  case "$line" in
    "worktree "*)
      wt=${"$"}{line#worktree }
      printf '\036W%s\n' "$wt"
      for dir in "$wt"/.agents/tasks/*/; do
        [ -f "$dir/todo.md" ] || continue
        printf '\036T%s\n' "$dir"; head -c 65536 "$dir/todo.md"
        # GNU stat, then BSD (macOS).
        printf '\036M%s\n' "$(stat -c %Y "$dir/todo.md" 2>/dev/null || stat -f %m "$dir/todo.md")"
        [ -f "$dir/plan.md" ] || continue
        printf '\036P\n'; head -c 65536 "$dir/plan.md"
      done ;;
    "branch refs/heads/"*) printf '\036B%s\n' "${"$"}{line#branch refs/heads/}" ;;
  esac
done
exit 0`;

export const TRASH = `
if command -v trash >/dev/null; then trash "$1"
elif command -v gio >/dev/null; then gio trash "$1"
else echo "Needs the trash or gio command" >&2; exit 1; fi`;

// What a branch changed since its base, uncommitted and new files included, without .agents/. The base is where
// it left the remote's default branch, else a local main or master, else only uncommitted work counts.
// New files go into a copy of the index, because git diff leaves out untracked files. The repo's own index
// stays as it is. Paths that end in / are repos inside this one, such as worktrees.
const BRANCH = String.raw`
git rev-parse -q --verify HEAD >/dev/null 2>&1 || exit 0
base=HEAD
for ref in origin/HEAD origin/main origin/master main master; do
  found=$(git merge-base HEAD "$ref" 2>/dev/null) && base=$found && break
done
index=$(mktemp) || exit 1
trap 'rm -f "$index"' EXIT
trap 'exit 130' HUP INT TERM
cp "$(git rev-parse --git-path index)" "$index" || exit 1
export GIT_INDEX_FILE="$index"
git ls-files --others --exclude-standard -- . ':(exclude).agents' | grep -v '/"\{0,1\}$' |
  git --literal-pathspecs add --intent-to-add --pathspec-from-file=- 2>/dev/null
`;

export const CHANGES = `${BRANCH}
git rev-list --count "$base..HEAD"
git diff --numstat --no-ext-diff --no-textconv "$base" -- . ':(exclude).agents' |
  awk '{ files++; add += $1; del += $2 } END { print files + 0, add + 0, del + 0 }'`;

const DIFF = `${BRANCH}
git diff "$base" -- . ':(exclude).agents'`;

// CHANGES' output as { commits, files, add, del }, or null when the branch has no changes.
export function parseChanges(output) {
  const [commits, files, add, del] = output.trim().split(/\s+/).map(Number);
  return commits || files ? { commits, files, add, del } : null;
}

// The tab.new arguments that show what a task's branch changed, in a terminal in its checkout.
export function diffTab(task) {
  return { name: `Diff: ${task.branch ?? "detached"}`, folder: task.checkout, argv: ["sh", "-c", DIFF] };
}

// The pull request of the checkout's branch.
export const PR = ["pr", "view", "--json", "number,url,state,statusCheckRollup"];

const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];

// PR's output as { number, url, state }. State is merged or closed, else its checks: failed, running, passed,
// or null without checks. A check that ran again counts once, with its last run.
export function parsePr(output) {
  const { number, url, state, statusCheckRollup } = JSON.parse(output);
  if (state !== "OPEN") return { number, url, state: state.toLowerCase() };
  const last = new Map();
  for (const check of statusCheckRollup ?? []) {
    const id = JSON.stringify([check.workflowName, check.name ?? check.context]), old = last.get(id);
    if (!old || (check.startedAt ?? "") >= (old.startedAt ?? "")) last.set(id, check);
  }
  // Actions checks have a status and a conclusion, commit statuses from other CI only a state.
  const results = [...last.values()].map((c) => {
    if (c.status ? c.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(c.state)) return "running";
    return PASSED.includes(c.status ? c.conclusion : c.state) ? "passed" : "failed";
  });
  return { number, url, state: ["failed", "running", "passed"].find((x) => results.includes(x)) ?? null };
}

const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "").trim();

// Lines outside fenced code: a fence can hold example headings and checkboxes.
function lines(text) {
  let fenced = false;
  return text.split(/\r?\n/).filter((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; return false; }
    return !fenced;
  });
}

// Two formats: a top-level checkbox per task, or a "## Task 1: ..." block whose checkboxes are its criteria.
export function parseTodo(text) {
  const all = lines(text);
  const todo = { title: null, status: null, source: null, steps: [], notes: parseNotes(all) };
  let block = null, notes = false;
  for (const line of all) {
    const heading = line.match(/^(#{1,6})\s+(?:\[([ xX])\]\s*)?(.+?)\s*$/);
    if (heading) {
      const [, marks, mark, name] = heading;
      if (marks.length === 1 && !todo.title) { todo.title = plain(name); continue; }
      if (/^(Task|Checkpoint)\b/i.test(name)) {
        block = { text: plain(name.replace(/^Task\s+[\w.]+\s*[:.-]\s*/i, "")), level: marks.length, own: mark, boxes: [] };
        todo.steps.push(block);
        notes = false;
      } else if (!block || marks.length <= block.level) {
        block = null;
        notes = /^Notes$/i.test(name);
      }
      continue;
    }
    const field = !block && line.match(/^(Status|Source):\s*(.+?)\s*$/i);
    if (field) { todo[field[1].toLowerCase()] ??= field[2]; continue; }
    const box = !notes && line.match(/^(\s*)[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (!box) continue;
    const done = box[2] !== " ";
    if (block) block.boxes.push(done);
    else if (!box[1]) todo.steps.push({ text: plain(box[3].replace(/^\**Task\s+[\w.]+\s*[:.-]\s*/i, "")), done });
  }
  let now = false;
  todo.steps = todo.steps.map(({ text, done, own, boxes }) => {
    done ??= own ? own !== " " : boxes.length > 0 && boxes.every(Boolean);
    const state = done ? "done" : now ? "todo" : "now";
    if (!done) now = true;
    return { text, state };
  });
  const finished = todo.steps.filter((s) => s.state === "done").length;
  todo.status = todo.status?.toLowerCase().match(/^(open|in-progress|done)\b/)?.[1]
    ?? (!finished ? "open" : finished === todo.steps.length ? "done" : "in-progress");
  return todo;
}

// The lines under a heading, up to the next heading of its level or above.
function section(all, name) {
  const at = all.findIndex((l) => /^#{2,6}\s/.test(l) && name.test(l.replace(/^#+\s+/, "").trim()));
  if (at < 0) return [];
  const level = all[at].match(/^#+/)[0].length, rest = all.slice(at + 1);
  const end = rest.findIndex((l) => (l.match(/^(#+)\s/)?.[1].length ?? 7) <= level);
  return end < 0 ? rest : rest.slice(0, end);
}

// Top-level bullets, with wrapped lines joined and nested bullets left out. A ticked one is settled.
function bullets(all) {
  const items = [];
  let open = false;
  for (const line of all) {
    const top = line.match(/^[-*]\s+(?:\[([ xX])\]\s+)?(.+)$/);
    if (top) { items.push({ text: top[2], done: /x/i.test(top[1] ?? "") }); open = true; }
    else if (open && /^\s+[^\s*-]/.test(line)) items.at(-1).text += ` ${line.trim()}`;
    else open = false;
  }
  return items.filter((x) => !x.done).map((x) => plain(x.text));
}

const KINDS = { decision: "decision", assumption: "assumption", "not done": "undone" };
function parseNotes(all) {
  return bullets(section(all, /^Notes$/i)).map((text) => {
    const m = text.match(/^(Decision|Assumption|Not done):\s*(.+)$/i);
    return m ? { kind: KINDS[m[1].toLowerCase()], text: m[2] } : { kind: "note", text };
  });
}

// Rows of "| Risk | Impact | Mitigation |", without the header.
function parseRisks(all) {
  const rows = all.filter((l) => /^\s*\|/.test(l)), rule = rows.findIndex((l) => /^[\s|:-]+$/.test(l));
  return rows.slice(rule + 1).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map(plain)).filter((c) => c[0])
    .map(([risk, impact, fix]) => `${risk}${impact ? ` (${impact})` : ""}${fix ? `: ${fix}` : ""}`);
}

// The plan's goal (first paragraph of its overview), decisions, open questions and risks.
export function parsePlan(text) {
  const all = lines(text), overview = section(all, /^Overview$/i).join("\n").trim().split(/\n\s*\n|\n#/)[0];
  const as = (kind) => (text) => ({ kind, text });
  return {
    overview: plain(overview.replace(/\s*\n\s*/g, " ")) || null,
    notes: [
      ...bullets(section(all, /^Architecture Decisions$/i)).map(as("decision")),
      ...bullets(section(all, /^Open Questions$/i)).map(as("question")),
      ...parseRisks(section(all, /^Risks\b/i)).map(as("risk")),
    ],
  };
}

// A tracker key in the branch (feat/eng-123-export) that the task's slug or source also has.
function onBranch(task) {
  return (task.branch?.match(/[a-z][a-z0-9]*-\d+/gi) ?? [])
    .some((key) => new RegExp(`(^|[^a-z0-9])${key}(?!\\d)`, "i").test(`${task.slug} ${task.source ?? ""}`));
}

// How long ago a time in ms was: "just now", "5m ago", "3h ago", "2d ago".
export function ago(ms, now = Date.now()) {
  const m = Math.floor((now - ms) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}

// SCRIPT's output as tasks: this checkout's first, and in each checkout the branch's own task first.
export function parseOutput(output) {
  let current = null, checkout = null, task = null;
  const tasks = [];
  for (const record of output.split("\x1e").slice(1)) {
    const end = record.indexOf("\n"), kind = record[0], value = record.slice(1, end), body = record.slice(end + 1);
    if (kind === "C") current = value;
    else if (kind === "W") checkout = { path: value, branch: null };
    else if (kind === "B") checkout.branch = value;
    else if (kind === "T") {
      const dir = value.replace(/\/+$/, ""), slug = dir.split("/").pop();
      task = { dir, slug, checkout, updated: null, overview: null, ...parseTodo(body) };
      tasks.push(task);
    } else if (kind === "M") {
      task.updated = Number(value) * 1000 || null;
    } else if (kind === "P") {
      const plan = parsePlan(body);
      task.overview = plan.overview;
      task.notes = [...plan.notes, ...task.notes];
    }
  }
  for (const t of tasks) {
    t.branch = t.checkout.branch;
    t.here = t.checkout.path === current;
    t.title ??= t.slug;
    t.checkout = t.checkout.path;
  }
  const rank = (t) => (t.here ? 0 : 2) + (onBranch(t) ? 0 : 1);
  return tasks.sort((a, b) => rank(a) - rank(b));
}

const STATUSES = ["in-progress", "open", "done"];

// Tasks in progress first, then open, then done, each in the order they had.
export function byStatus(tasks) {
  return tasks.toSorted((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status));
}

export function parseCheckouts(output) {
  return output.split("\x1e").filter((r) => r[0] === "W").map((r) => r.slice(1, r.indexOf("\n")));
}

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

// "ENG-123 (https://...)", "[ENG-123](https://...)" or only an address, as { label, url }. Only web addresses count.
export function parseSource(source) {
  const url = source?.match(/https?:\/\/[^\s)>]+/i)?.[0] ?? null;
  const label = source && plain(source).replace(/\s*\(https?:[^)]*\)$/i, "");
  return { label: label || null, url };
}
