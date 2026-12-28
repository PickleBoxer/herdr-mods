import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseWorktrees } from "../../mods/agent-tasks/shared/checkouts.js";
import { agentsOn } from "../../mods/agent-tasks/shared/task-agents.js";
import { SCRIPT, byStatus, parseOutput, parsePlan, parseSource, parseTodo, sourceKey } from "../../mods/agent-tasks/shared/task-files.js";

test("one checkbox per task", () => {
  const todo = parseTodo(`# Fix rounding

Source: ENG-123 (https://linear.app/acme/issue/ENG-123)

- [x] Totals round \`half up\`
  - Verify: \`npm test\`
- [ ] Refunds
  - [ ] nested criterion
- [ ] Docs

## Notes

- [ ] Assumption: not a step
- Decision: round lines,
  not totals
  - nested
- Not done: old exports
- Plain note
`);
  assert.equal(todo.title, "Fix rounding");
  assert.equal(todo.status, "in-progress");
  assert.equal(todo.source, "ENG-123 (https://linear.app/acme/issue/ENG-123)");
  assert.deepEqual(todo.steps, [
    { text: "Totals round half up", state: "done" },
    { text: "Refunds", state: "now" },
    { text: "Docs", state: "todo" },
  ]);
  assert.deepEqual(todo.notes, [
    { kind: "assumption", text: "not a step" }, { kind: "decision", text: "round lines, not totals" },
    { kind: "undone", text: "old exports" }, { kind: "note", text: "Plain note" },
  ]);
});

test("task blocks are done when all their checkboxes are", () => {
  const todo = parseTodo(`# Export
## Phase 1
## Task 1: Add the endpoint
**Acceptance criteria:**
- [x] a
**Verification:**
- [x] b
## Task 2: Add the button
- [x] a
- [ ] b
\`\`\`markdown
## Task 9: an example
\`\`\`
## Checkpoint: After Tasks 1-2
- [ ] Tests pass
`);
  assert.deepEqual(todo.steps, [
    { text: "Add the endpoint", state: "done" },
    { text: "Add the button", state: "now" },
    { text: "Checkpoint: After Tasks 1-2", state: "todo" },
  ]);
  assert.equal(todo.status, "in-progress");
});

test("slice blocks read like task blocks", () => {
  const { steps } = parseTodo(`# Export
## Slice 1: Add the endpoint
Depends on: nothing
- [x] a
- [x] b
## Slice 2: Add the button
- [ ] a
- [ ] b
## Slices to come
- [ ] Docs
`);
  assert.deepEqual(steps, [
    { text: "Add the endpoint", state: "done" }, { text: "Add the button", state: "now" }, { text: "Docs", state: "todo" },
  ]);
});

test("a date or name before a note's colon goes last", () => {
  const { notes } = parseTodo(`## Notes
- Decision 2026-12-24 (Ana): one try
- Decision 2026-12-24: no flag
- Assumption (slice 1): one supplier
- Deviation (Ana, 2026-12-24): semicolons
- Decision made later: a plain note
`);
  assert.deepEqual(notes, [
    { kind: "decision", text: "one try (2026-12-24, Ana)" }, { kind: "decision", text: "no flag (2026-12-24)" },
    { kind: "assumption", text: "one supplier (slice 1)" }, { kind: "deviation", text: "semicolons (Ana, 2026-12-24)" }, { kind: "note", text: "Decision made later: a plain note" },
  ]);
});

test("the status follows the checkboxes", () => {
  assert.equal(parseTodo("- [ ] a\n- [ ] b").status, "open");
  assert.equal(parseTodo("- [x] a\n- [ ] b").status, "in-progress");
  assert.equal(parseTodo("- [x] a\n- [x] b").status, "done");
  assert.equal(parseTodo("").status, "open");
  assert.equal(parseTodo("## Task 1: A\n- [x] a\n- [ ] b").status, "in-progress", "before the first step is finished");
  assert.equal(parseTodo("- [ ] a\n## Notes\n- [x] b").status, "open", "a ticked note is no progress");
  assert.equal(parseTodo("Status: in-progress\n- [x] a").status, "done", "older files have a status line");
});

test("the plan's overview is its first paragraph", () => {
  assert.equal(parsePlan("# Plan\n\n## Overview\n\nExport **orders**\nas CSV.\n\nMore.").overview, "Export orders as CSV.");
  assert.equal(parsePlan("# Plan\n\n## Overview\n## Risks\n- x").overview, null);
  assert.equal(parsePlan("# Plan").overview, null);
});

test("the plan's decisions, open questions and risks", () => {
  const { notes } = parsePlan(`## Architecture Decisions
- **CSV**, not XLSX
### Detail
## Risks and Mitigations
| Risk | Impact | Mitigation |
|------|:------:|------------|
| Slow query | High | Add an index |

## Open Questions
- [x] settled
- Who may export?
`);
  assert.deepEqual(notes, [
    { kind: "decision", text: "CSV, not XLSX" }, { kind: "question", text: "Who may export?" },
    { kind: "risk", text: "Slow query (High): Add an index" },
  ]);
});

test("the plan's deviations, assumptions and skipped work, without its facts", () => {
  const { notes } = parsePlan(`## Facts
- 400 orders a day
## Deviations
- Semicolons, not commas
## Assumptions
- [x] confirmed
- Totals round per line
## Not done
- XLSX
`);
  assert.deepEqual(notes, [
    { kind: "deviation", text: "Semicolons, not commas" }, { kind: "assumption", text: "Totals round per line" },
    { kind: "undone", text: "XLSX" },
  ]);
});

test("risks as bullets", () => {
  assert.deepEqual(parsePlan("## Risks\n\n- **Slow query:** add\n  an index\n- [x] settled\n\n### Dashboards\n- Two alerts").notes, [
    { kind: "risk", text: "Slow query: add an index" }, { kind: "risk", text: "Two alerts" },
  ]);
});

test("reads every checkout: this one first, the branch's task first", (t) => {
  const base = mkdtempSync(join(tmpdir(), "agent tasks "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const main = join(base, "main"), tree = join(base, "tree");
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd: main, stdio: "pipe" });
  const add = (root, slug, files) => {
    mkdirSync(join(root, ".agents/tasks", slug), { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, ".agents/tasks", slug, name), text);
  };
  mkdirSync(main);
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "x");
  git("worktree", "add", "-q", "-b", "feat/eng-12-b", tree);
  add(main, "on-main", { "todo.md": "# On main\n- [ ] a" });
  add(tree, "a-other", { "todo.md": "# Other (ENG-123)\n- [ ] a" });
  add(tree, "eng-12-b", { "todo.md": "Branch: feat/eng-12-b\n- [ ] a", "plan.md": "## Overview\nWhy." });
  add(tree, "no-todo", { "plan.md": "x" });

  const read = (cwd) => parseOutput(spawnSync("sh", ["-c", SCRIPT], { cwd, encoding: "utf8" }).stdout);
  const tasks = read(tree);
  assert.deepEqual(tasks.map((x) => [x.title, x.here, x.branch]), [
    ["eng-12-b", true, "feat/eng-12-b"], ["Other (ENG-123)", true, "feat/eng-12-b"], ["On main", false, "main"],
  ]);
  assert.equal(tasks[0].overview, "Why.");
  utimesSync(join(tree, ".agents/tasks/eng-12-b/todo.md"), 1_700_000_000, 1_700_000_000);
  assert.equal(read(tree)[0].updated, 1_700_000_000_000);
  assert.deepEqual(read(main).map((x) => x.here), [true, false, false]);
  assert.equal(spawnSync("sh", ["-c", SCRIPT], { cwd: base }).status, 3);
  // Stops at the failing command, with the worktree detached.
  assert.throws(() => git("-C", tree, "rebase", "--root", "-x", "false"));
  assert.deepEqual(read(tree).map((x) => [x.slug, x.branch]),
    [["eng-12-b", "feat/eng-12-b"], ["a-other", "feat/eng-12-b"], ["on-main", "main"]]);
});

test("a task's place is the only other checkout with its branch", () => {
  const todo = (slug, branch) => `\x1eT/ws/.agents/tasks/${slug}/\n# ${slug}\nBranch: ${branch}\n\x1eM100\n`;
  const tree = (path, branch) => `\x1eW${path}\n\x1eB${branch}\n`;
  const output = "\x1eC/ws\n" + tree("/ws", "ana/here") + todo("here", "ana/here") + todo("tree", "ana/a") + todo("none", "ana/none")
    + todo("both", "ana/both") + todo("main", "main") + tree("/ws/shop", "main") + tree("/ws/shop/.claude/worktrees/a", "ana/a")
    + tree("/ws/shop/.claude/worktrees/b", "ana/both") + tree("/ws/front", "ana/both");
  assert.deepEqual(Object.fromEntries(parseOutput(output).map((x) => [x.slug, x.place])),
    { here: null, tree: "/ws/shop/.claude/worktrees/a", none: null, both: null, main: null });
});

test("reads the checkouts of the repos directly inside, but not their tasks", (t) => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "agent tasks ")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const shop = join(base, "shop"), tree = join(shop, "trees/a");
  const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, stdio: "pipe" });
  mkdirSync(shop);
  for (const dir of [base, shop]) {
    git(dir, "init", "-q", "-b", "main");
    git(dir, "commit", "-q", "--allow-empty", "-m", "x");
    mkdirSync(join(dir, ".agents/tasks/a"), { recursive: true });
    writeFileSync(join(dir, ".agents/tasks/a/todo.md"), "Branch: ana/a\n- [ ] a");
  }
  git(shop, "worktree", "add", "-q", "-b", "ana/a", tree);

  const read = (env) => spawnSync("sh", ["-c", SCRIPT], { cwd: base, encoding: "utf8", env: { ...process.env, ...env } }).stdout;
  const tasks = parseOutput(read()), checkouts = parseWorktrees(read());
  assert.deepEqual(tasks.map((x) => x.checkout), [base]);
  assert.deepEqual(checkouts.map((x) => [x.path, x.branch]), [[base, "main"], [shop, "main"], [tree, "ana/a"]]);
  const agent = { address: "t1", status: "working", cwd: tree, task: null };
  assert.equal(agentsOn(tasks, checkouts, [agent]).get(tasks[0].dir), agent);
  assert.deepEqual(parseWorktrees(read({ HOME: base })).map((x) => x.path), [base], "not inside the home folder");
});

test("a branch ends before a comma or other text", () => {
  const branch = (text) => parseTodo(`Branch: ${text}`).branch;
  assert.equal(branch("ana/a, stacked on ana/b"), "ana/a");
  assert.equal(branch("`ana/a`, off `origin/main`"), "ana/a");
  assert.equal(branch("ana/v1.2"), "ana/v1.2");
});

test("in progress first, then open, then done", () => {
  const tasks = [["a", "done"], ["b", "open"], ["c", "in-progress"], ["d", "open"], ["e", "in-progress"]].map(([slug, status]) => ({ slug, status }));
  assert.deepEqual(byStatus(tasks).map((x) => x.slug), ["c", "e", "b", "d", "a"]);
});

test("the source's name and web address", () => {
  const url = "https://linear.app/acme/issue/ENG-123";
  assert.deepEqual(parseSource(`ENG-123 (${url})`), { label: "ENG-123", url });
  assert.deepEqual(parseSource(`[ENG-123](${url})`), { label: "ENG-123", url });
  assert.deepEqual(parseSource(url), { label: url, url });
  assert.deepEqual(parseSource("ENG-123"), { label: "ENG-123", url: null });
  assert.deepEqual(parseSource("ENG-123 (file:///etc/passwd)"), { label: "ENG-123 (file:///etc/passwd)", url: null });
  assert.deepEqual(parseSource(null), { label: null, url: null });
});

test("the Linear key in a source", () => {
  assert.equal(sourceKey("ENG-123 (https://linear.app/acme/issue/ENG-123/export)"), "ENG-123");
  assert.equal(sourceKey("https://linear.app/acme/issue/eng-9"), "ENG-9");
  assert.equal(sourceKey("ENG-5"), "ENG-5");
  assert.equal(sourceKey("ENG-5 (https://acme.atlassian.net/browse/ENG-5)"), null, "another tracker's issue isn't in Linear");
  assert.equal(sourceKey("a talk with Ana"), null);
  assert.equal(sourceKey(null), null);
});

test("a task's own branch comes before the checked-out one", () => {
  const todo = (slug, text) => `\x1eT/repo/.agents/tasks/${slug}/\n# ${slug}\n${text}\n\x1eM100\n`;
  const output = "\x1eC/repo\n\x1eW/repo\n\x1eBfeat/export\n" + todo("import", "Branch: feat/import") + todo("old", "- [ ] a")
    + todo("export", "Branch: `feat/export`") + todo("fenced", "```\nBranch: feat/example\n```");
  assert.deepEqual(parseOutput(output).map((x) => [x.slug, x.branch, x.onBranch, x.ownBranch]), [
    ["export", "feat/export", true, true], // The checked-out branch's own task first.
    ["import", "feat/import", false, true],
    ["old", "feat/export", true, false],
    ["fenced", "feat/export", true, false],
  ]);
});
