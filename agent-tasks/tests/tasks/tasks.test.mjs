// node --test agent-tasks/tests/tasks/tasks.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CREATE, SCRIPT, TRASH, byStatus, issueTask, newTask, parseOutput, parsePlan, parseSource, parseTodo, issueKeys, taskIssue } from "../../mods/agent-tasks/tasks/tasks.js";

test("one checkbox per task", () => {
  const todo = parseTodo(`# Fix rounding

Status: in-progress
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

test("a missing status follows the checkboxes", () => {
  assert.equal(parseTodo("- [ ] a\n- [ ] b").status, "open");
  assert.equal(parseTodo("- [x] a\n- [x] b").status, "done");
  assert.equal(parseTodo("").status, "open");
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
  add(main, "on-main", { "todo.md": "# On main\nStatus: in-progress\n- [ ] a" });
  add(tree, "a-other", { "todo.md": "# Other (ENG-123)\n- [ ] a" });
  add(tree, "eng-12-b", { "todo.md": "- [ ] a", "plan.md": "## Overview\nWhy." });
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
  assert.deepEqual(read(tree).map((x) => [x.slug, x.branch, x.rebasing]),
    [["eng-12-b", "feat/eng-12-b", true], ["a-other", "feat/eng-12-b", true], ["on-main", "main", false]]);
});

const linear = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"], title: "Export  orders\n as CSV", url: "https://linear.app/acme/issue/ENG-1/export", branch: "ana/eng-1-export-orders-as-csv" };

test("a new task has the issue's fields, in a folder named after the branch", () => {
  const { slug, text } = newTask(linear), todo = parseTodo(text);
  assert.equal(slug, "eng-1-export-orders-as-csv");
  assert.deepEqual([todo.title, todo.status, todo.source, todo.branch, todo.steps, todo.notes],
    ["Export orders as CSV", "open", `ENG-1 (${linear.url})`, linear.branch, [], []]);
  assert.equal(newTask({ ...linear, branch: "ENG-1/../Größe & co" }).slug, "gr-e-co");
  assert.equal(newTask({ ...linear, branch: "ana/输出" }).slug, "eng-1", "without a usable name, the key");
});

test("creates a task's folder once, out of git", (t) => {
  const base = mkdtempSync(join(tmpdir(), "new task "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const create = (text, cwd = base) => spawnSync("sh", ["-c", CREATE, "sh", "eng-1-export", text], { cwd, encoding: "utf8" }).status;
  assert.equal(create("x"), 3, "not in a git repo");
  execFileSync("git", ["init", "-q"], { cwd: base });
  mkdirSync(join(base, "src"));
  assert.equal(create("# It's \"$HOME\" %s\n", join(base, "src")), 0);
  const file = join(base, ".agents/tasks/eng-1-export/todo.md");
  assert.equal(readFileSync(file, "utf8"), "# It's \"$HOME\" %s\n");
  assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: base, encoding: "utf8" }), "");
  assert.equal(create("other"), 4, "never overwrites a folder");
  assert.equal(readFileSync(file, "utf8"), "# It's \"$HOME\" %s\n");
});

test("an issue's task: by its source or folder, not by the checked-out branch", () => {
  const task = (slug, source = null) => ({ slug, source, branch: "ana/eng-1-x" });
  const named = task("export", `ENG-1 (${linear.url})`), old = task("old", "OLD-9"), folder = task("eng-1-x"), other = task("other");
  assert.equal(issueTask(linear, [other, named]), named);
  assert.equal(issueTask(linear, [other, old]), old, "by a key from before it moved");
  assert.equal(issueTask(linear, [other, folder]), folder);
  assert.equal(issueTask(linear, [other]), null);
});

test("in progress first, then open, then done", () => {
  const tasks = [["a", "done"], ["b", "open"], ["c", "in-progress"], ["d", "open"], ["e", "in-progress"]].map(([slug, status]) => ({ slug, status }));
  assert.deepEqual(byStatus(tasks).map((x) => x.slug), ["c", "e", "b", "d", "a"]);
});

test("moves a folder with the trash command there is, and never deletes it", (t) => {
  const base = mkdtempSync(join(tmpdir(), "agent trash "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const folder = join(base, "a task");
  mkdirSync(folder);
  // Stubs that print their arguments, so the test doesn't touch the real Trash.
  const bin = (name, ...commands) => {
    mkdirSync(join(base, name));
    for (const c of commands) {
      writeFileSync(join(base, name, c), `#!/bin/sh\nprintf '%s|' ${c} "$@"`);
      chmodSync(join(base, name, c), 0o755);
    }
    return spawnSync("/bin/sh", ["-c", TRASH, "sh", folder], { env: { PATH: join(base, name) }, encoding: "utf8" });
  };
  assert.equal(bin("mac", "trash", "gio").stdout, `trash|${folder}|`);
  assert.equal(bin("linux", "gio").stdout, `gio|trash|${folder}|`);
  const none = bin("none");
  assert.equal(none.status, 1);
  assert.match(none.stderr, /Needs the trash or gio command/);
  assert.ok(existsSync(folder));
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

test("the Linear issue a task is about", () => {
  const keys = (source, slug = "export", branch = null) => issueKeys({ source, slug, branch }).map((x) => x.key);
  assert.deepEqual(keys("ENG-123 (https://linear.app/acme/issue/ENG-123/export)", "ops-1-x"), ["ENG-123"]);
  assert.deepEqual(keys("https://linear.app/acme/issue/eng-9"), ["ENG-9"]);
  assert.deepEqual(keys("ENG-5"), ["ENG-5"]);
  // Another tracker's issue isn't in Linear.
  assert.deepEqual(keys("ENG-5 (https://acme.atlassian.net/browse/ENG-5)", "eng-5-x", "eng-5"), []);
  assert.deepEqual(keys("a talk with Ana", "eng-5-x"), []);
  assert.deepEqual(keys(null, "eng-123-export", "feat/utf-8-ops-7"), ["ENG-123", "UTF-8", "OPS-7"]);
  assert.deepEqual(keys(null, "export", "main"), []);
  assert.deepEqual(issueKeys({ source: "ENG-5" }), [{ key: "ENG-5", by: "source" }]);
  assert.deepEqual(issueKeys({ source: null, slug: "eng-1-x", branch: "eng-1-ops-7" }), [{ key: "ENG-1", by: "folder" }, { key: "OPS-7", by: "branch" }]);
});

test("a task's own branch comes before the checked-out one", () => {
  const todo = (slug, text) => `\x1eT/repo/.agents/tasks/${slug}/\n# ${slug}\n${text}\n\x1eM100\n`;
  const output = "\x1eC/repo\n\x1eW/repo\n\x1eBfeat/export\n" + todo("import", "Branch: feat/import") + todo("old", "Status: open")
    + todo("export", "Branch: `feat/export`") + todo("fenced", "```\nBranch: feat/example\n```");
  assert.deepEqual(parseOutput(output).map((x) => [x.slug, x.branch, x.onBranch]), [
    ["export", "feat/export", true], // The checked-out branch's own task first.
    ["import", "feat/import", false],
    ["old", "feat/export", true],
    ["fenced", "feat/export", true],
  ]);
});

test("a task's issue: from its source, else its folder, else its branch, also by an old key", () => {
  const issue = (id, uuid, previous = []) => ({ id, uuid, previous });
  const other = issue("ENG-2", "u-other"), named = [issue("OPS-7", "u-moved", ["ENG-1"]), other, issue("ENG-3", "u-third")];
  const on = (task, data = { named, issues: [] }) => { const match = taskIssue(task, data); return match && [match.issue.uuid, match.by]; };
  const url = "https://linear.app/acme/issue/ENG-1/export";
  assert.deepEqual(on({ source: url, slug: "eng-2-x", branch: "eng-3" }), ["u-moved", "source"]);
  assert.deepEqual(on({ source: null, slug: "eng-1-x", branch: "eng-3" }), ["u-moved", "folder"]);
  assert.deepEqual(on({ source: null, slug: "utf-8", branch: "feat/eng-3" }), ["u-third", "branch"]);
  assert.deepEqual(on({ source: null, slug: "eng-2-x", branch: null }, { named: [], issues: [other] }), ["u-other", "folder"]);
  // A source that Linear doesn't know isn't replaced by a guess.
  assert.equal(on({ source: "https://linear.app/acme/issue/ENG-99", slug: "eng-2-x", branch: "eng-3" }), null);
  assert.equal(on({ source: null, slug: "eng-2-x", branch: null }, null), null);
});
