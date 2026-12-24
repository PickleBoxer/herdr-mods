// Reads agents' task folders for the Tasks panel. Agents write them (pickle's references/task-folder.md
// defines the format); the panels read them, can create one for a Linear issue and can move a done one to the Trash. They live in <repo>/.agents/tasks/<slug>/, in every worktree, kept out of git:
//   todo.md    title, "Status:", "Source:", "Branch:", the steps (checkboxes or "## Task N" blocks), and "## Notes":
//              "Decision:", "Assumption:" and "Not done:" lines
//   plan.md    optional: Overview (the goal), Architecture Decisions, Open Questions, Risks
//
//   SCRIPT         shell script that prints the files of every worktree, run by main.js every 5 s while shown
//   CREATE         shell script that makes the folder $1 with a todo.md that holds $2
//   newTask        those two for a Linear issue
//   TRASH          shell script that moves the folder $1 to the Trash (macOS, or gio on Linux)
//   parseOutput    SCRIPT's output as tasks: this checkout's first, the branch's own task before the others
//   byStatus       tasks in progress first, then open, then done
//   parseSource    a "Source:" value as its name and web address
//   issueKeys      the Linear issue keys a task may be about
//   taskIssue      its Linear issue
//   issueTask      the task of a Linear issue
//   parseTodo, parsePlan    one file each
//
// No Herdr imports, so `node --test agent-tasks/tests/tasks/tasks.test.mjs` can run it.

import { WORKTREES, parseWorktrees } from "../shared/checkouts.js";
import { isIssue, issueByKey, keysIn } from "../shared/issues.js";

// Records start with \x1e and a letter: C current checkout, W, B and G a checkout as in shared/checkouts.js, T todo.md, M when it was last changed, P plan.md.
export const SCRIPT = String.raw`${WORKTREES}
top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 3
printf '\036C%s\n' "$top"
rs=$(printf '\036')
worktrees . | while IFS= read -r line; do
  printf '%s\n' "$line"
  case "$line" in "$rs"W*) wt=${"$"}{line#??} ;; *) continue ;; esac
  for dir in "$wt"/.agents/tasks/*/; do
    [ -f "$dir/todo.md" ] || continue
    printf '\036T%s\n' "$dir"; head -c 65536 "$dir/todo.md"
    # GNU stat, then BSD (macOS).
    printf '\036M%s\n' "$(stat -c %Y "$dir/todo.md" 2>/dev/null || stat -f %m "$dir/todo.md")"
    [ -f "$dir/plan.md" ] || continue
    printf '\036P\n'; head -c 65536 "$dir/plan.md"
  done
done
exit 0`;

// Exits with 3 outside a git repo, and with 4 when the folder exists, because that can be other work.
export const CREATE = `
top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 3
dir="$top/.agents/tasks"
mkdir -p "$dir" || exit 1
git -C "$top" check-ignore -q ".agents/tasks/$1/todo.md" || printf '*\\n' > "$dir/.gitignore" || exit 1
[ -e "$dir/$1" ] && exit 4
mkdir "$dir/$1" && printf '%s' "$2" > "$dir/$1/todo.md"`;

// A Linear issue's task as { slug, text }. Linear's branch name is copied, because it changes with the issue's title.
export function newTask({ id, title, url, branch }) {
  const slug = branch.split("/").at(-1).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    slug: slug || id.toLowerCase(),
    text: `# ${title.replace(/\s+/g, " ").trim()}\n\nStatus: open\nSource: ${id} (${url})\nBranch: ${branch}\n`,
  };
}

export const TRASH = `
if command -v trash >/dev/null; then trash "$1"
elif command -v gio >/dev/null; then gio trash "$1"
else echo "Needs the trash or gio command" >&2; exit 1; fi`;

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
  const todo = { title: null, status: null, source: null, branch: null, steps: [], notes: parseNotes(all) };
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
    const field = !block && line.match(/^(Status|Source|Branch):\s*(.+?)\s*$/i);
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
  todo.branch = todo.branch?.match(/[^\s`]+/)?.[0] ?? null;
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

// Whether a task without a "Branch:" has a tracker key of the checked-out one (feat/eng-123-export) in its slug or source.
function hasKey(task) {
  return (task.branch?.match(/[a-z][a-z0-9]*-\d+/gi) ?? [])
    .some((key) => new RegExp(`(^|[^a-z0-9])${key}(?!\\d)`, "i").test(`${task.slug} ${task.source ?? ""}`));
}

// SCRIPT's output as tasks: this checkout's first, and in each checkout the branch's own task first. A task's branch is
// the one in its todo.md, else the checked-out one, and onBranch is whether that one is checked out.
export function parseOutput(output) {
  const checkouts = parseWorktrees(output);
  let current = null, checkout = null, task = null;
  const tasks = [], own = new Set();
  for (const record of output.split("\x1e").slice(1)) {
    const end = record.indexOf("\n"), kind = record[0], value = record.slice(1, end), body = record.slice(end + 1);
    if (kind === "C") current = value;
    else if (kind === "W") checkout = checkouts.find((x) => x.path === value);
    else if (kind === "T") {
      const dir = value.replace(/\/+$/, ""), slug = dir.split("/").pop();
      const todo = parseTodo(body), branch = todo.branch ?? checkout.branch, onBranch = branch === checkout.branch;
      task = { dir, slug, checkout: checkout.path, rebasing: checkout.rebasing, updated: null, overview: null, ...todo, branch, onBranch };
      if (todo.branch ? onBranch : hasKey(task)) own.add(task);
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
    t.here = t.checkout === current;
    t.title ??= t.slug;
  }
  const rank = (t) => (t.here ? 0 : 2) + (own.has(t) ? 0 : 1);
  return tasks.sort((a, b) => rank(a) - rank(b));
}

const STATUSES = ["in-progress", "open", "done"];

// Tasks in progress first, then open, then done, each in the order they had.
export function byStatus(tasks) {
  return tasks.toSorted((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status));
}

// "ENG-123 (https://...)", "[ENG-123](https://...)" or only an address, as { label, url }. Only web addresses count.
export function parseSource(source) {
  const url = source?.match(/https?:\/\/[^\s)>]+/i)?.[0] ?? null;
  const label = source && plain(source).replace(/\s*\(https?:[^)]*\)$/i, "");
  return { label: label || null, url };
}

// The Linear issue keys a task may be about as { key, by }, the likeliest first: by its "source", else its "folder"'s
// name, else its "branch". Names like utf-8 look like keys too, so only one that Linear knows counts.
export function issueKeys({ source, slug, branch }) {
  const { label, url } = parseSource(source);
  if (url && !/^https?:\/\/linear\.app\//i.test(url)) return [];
  // A source is explicit, so without an issue in it the folder and the branch don't count.
  if (source) {
    const key = url?.match(/\/issue\/([a-z][a-z0-9]*-\d+)/i)?.[1] ?? label?.match(/^[a-z][a-z0-9]*-\d+\b/i)?.[0];
    return key ? [{ key: key.toUpperCase(), by: "source" }] : [];
  }
  const folder = slug?.match(/^[a-z][a-z0-9]*-\d+(?=-|$)/i)?.[0].toUpperCase();
  return [...(folder ? [{ key: folder, by: "folder" }] : []),
    ...[...new Set(keysIn(branch))].filter((key) => key !== folder).map((key) => ({ key, by: "branch" }))];
}

// A task's Linear issue as { issue, by }, with by from issueKeys, or null. Data is shared("status.linear").
export const taskIssue = (task, data) => issueKeys(task).map(({ key, by }) => ({ issue: issueByKey(data, key), by })).find((x) => x.issue) ?? null;

// The task of an issue, or null. Not by the branch: without a "Branch:", that is only the checked-out one.
export const issueTask = (issue, tasks) => tasks.find((task) => issueKeys(task).some(({ key, by }) => by !== "branch" && isIssue(issue, key))) ?? null;
