// node --test agent-tasks/mods/agent-tasks/tasks.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CHANGES, SCRIPT, TRASH, agentsOn, ago, byStatus, diffTab, namedTask, parseChanges, parseCheckouts, parseOutput, parsePlan, parsePr, parseSource, parseTodo, startTab } from "./tasks.js";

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
});

test("how long ago", () => {
  const now = 1_700_000_000_000, m = 60_000;
  assert.deepEqual([-5 * m, 0, m, 59 * m, 60 * m, 1439 * m, 1440 * m, 4000 * m].map((x) => ago(now - x, now)),
    ["just now", "just now", "1m ago", "59m ago", "1h ago", "23h ago", "1d ago", "2d ago"]);
});

test("in progress first, then open, then done", () => {
  const tasks = [["a", "done"], ["b", "open"], ["c", "in-progress"], ["d", "open"], ["e", "in-progress"]].map(([slug, status]) => ({ slug, status }));
  assert.deepEqual(byStatus(tasks).map((x) => x.slug), ["c", "e", "b", "d", "a"]);
});

test("an agent that names no task is on one in progress in its checkout", () => {
  const output = "\x1eC/r\n\x1eW/r\n\x1eW/r/trees/a\n\x1eBfeat/a\n\x1eW/r/trees/empty\n";
  assert.deepEqual(parseCheckouts(output), ["/r", "/r/trees/a", "/r/trees/empty"]);
  const task = (dir, checkout, status) => ({ dir, checkout, status });
  const tasks = [task("m1", "/r", "in-progress"), task("m2", "/r", "in-progress"), task("a0", "/r/trees/a", "open"), task("a1", "/r/trees/a", "in-progress")];
  const on = (...folders) => [...agentsOn(tasks, parseCheckouts(output), folders.map((cwd) => ({ cwd, status: "blocked" })))].map(([dir, a]) => [dir, a.cwd]);
  assert.deepEqual(on("/r"), [["m1", "/r"]]);
  assert.deepEqual(on("/r/trees/a/src", "/r/src"), [["a1", "/r/trees/a/src"], ["m1", "/r/src"]]);
  assert.deepEqual(on("/r", "/r/src"), [["m1", "/r"]]);
  assert.deepEqual(on("/r/trees/empty", "/r2", null), []);
});

test("agents on several tasks in one checkout", () => {
  const since = 1_700_000_000_000, m = 60_000;
  const task = (slug, status, age) => ({ dir: slug, slug, checkout: "/r", status, updated: since - age * m });
  const tasks = [task("a", "in-progress", 50), task("b", "in-progress", 5), task("c", "open", 9), task("d", "done", 2), task("e", "done", 99)];
  const on = (...list) => Object.fromEntries([...agentsOn(tasks, ["/r"], list.map(([address, slug, status = "working"]) => ({ address, slug, status, cwd: "/r", since })))]
    .map(([dir, a]) => [dir, a.address]));
  assert.deepEqual(on(["t1", "a"], ["t2", "b"], ["t3", "c"]), { a: "t1", b: "t2", c: "t3" });
  assert.deepEqual(on(["t1", null]), { b: "t1" }, "the one that changed last");
  assert.deepEqual(on(["t1", null], ["t2", "b"]), { a: "t1", b: "t2" }, "not one another agent names");
  assert.deepEqual(on(["t1", "d", "done"]), { d: "t1" }, "just finished, before the ones in progress");
  assert.deepEqual(on(["t1", "e", "done"]), { b: "t1" }, "done long ago, so it is on something else");
  assert.deepEqual(on(["t1", "d"]), { b: "t1" }, "still working after its task was done");
  assert.deepEqual(on(["t1", "gone"]), { b: "t1" });
});

test("the task a terminal names: its label, else its start message", () => {
  const started = { argv: ["claude", startTab({ title: "A", slug: "eng-1-a", checkout: "/r" }, [{ key: "claude", installed: true, run: ["claude"] }]).task] };
  assert.equal(namedTask(started), "eng-1-a");
  assert.equal(namedTask({ ...started, labels: { task: "eng-2-b" } }), "eng-2-b");
  assert.equal(namedTask({ argv: ["claude"], labels: { where: "x" } }), null);
  assert.equal(namedTask(undefined), null);
});

test("the most urgent agent shows, and an idle one doesn't", () => {
  const tasks = [{ dir: "a", checkout: "/r", status: "in-progress" }];
  const shown = (...statuses) => agentsOn(tasks, ["/r"], statuses.map((status) => ({ cwd: "/r", status }))).get("a")?.status;
  assert.equal(shown("working", "done", "blocked"), "blocked");
  assert.equal(shown("idle", "working", "done"), "done");
  assert.equal(shown("idle", "working"), "working");
  assert.equal(shown("idle"), undefined);
});

test("a finished agent is on the done task it just changed", () => {
  const since = 1_700_000_000_000, m = 60_000;
  const task = (dir, status, age) => ({ dir, checkout: "/r", status, updated: since - age * m });
  const on = (tasks, agent) => [...agentsOn(tasks, ["/r"], [{ cwd: "/r", status: "done", since, ...agent }]).keys()];
  const old = task("old", "done", 31), earlier = task("earlier", "done", 20), last = task("last", "done", 1);
  assert.deepEqual(on([old, earlier, last]), ["last"]);
  assert.deepEqual(on([last, task("now", "in-progress", 60)]), ["now"]);
  assert.deepEqual(on([old, task("later", "done", -1), task("open", "open", 1)]), []);
  assert.deepEqual(on([last], { status: "working" }), []);
  assert.deepEqual(on([last], { since: null }), []);
});

test("starts Claude Code on a task, else the first installed agent", () => {
  const task = { title: "Export orders", slug: "eng-1-export", checkout: "/r/trees/a" };
  const agent = (key, installed) => ({ key, installed, run: [key] });
  const tab = startTab(task, [agent("pi", true), agent("claude", true)]);
  assert.deepEqual([tab.name, tab.folder, tab.argv], ["Export orders", "/r/trees/a", ["claude"]]);
  assert.match(tab.task, /\.agents\/tasks\/eng-1-export\/.*todo\.md/);
  assert.deepEqual(startTab(task, [agent("codex", false), agent("pi", true), agent("claude", false)]).argv, ["pi"]);
  assert.equal(startTab(task, [agent("claude", false)]), null);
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

test("what a branch changed since its base", (t) => {
  const base = mkdtempSync(join(tmpdir(), "changes-"));
  t.after(() => rmSync(base, { recursive: true }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd: base, stdio: "pipe", encoding: "utf8" });
  const sh = (argv) => { const r = spawnSync(argv[0], argv.slice(1), { cwd: base, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const read = () => parseChanges(sh(["sh", "-c", CHANGES]));
  git("init", "-qb", "main");
  assert.equal(read(), null);
  writeFileSync(join(base, "a.txt"), "1\n2\n");
  git("add", ".");
  git("commit", "-qm", "one");
  assert.equal(read(), null);
  git("checkout", "-qb", "feat");
  writeFileSync(join(base, "a.txt"), "1\n2\n3\n");
  git("commit", "-qam", "two");
  assert.deepEqual(read(), { commits: 1, files: 1, add: 1, del: 0 });
  // Uncommitted and new files count. Task files and a worktree inside the repo don't.
  writeFileSync(join(base, "a.txt"), "2\n3\n");
  writeFileSync(join(base, "né w[1].txt"), "new\n");
  mkdirSync(join(base, ".agents/tasks/x"), { recursive: true });
  writeFileSync(join(base, ".agents/tasks/x/todo.md"), "# X\n");
  git("worktree", "add", "-q", "-b", "other", "inner");
  const status = git("status", "--porcelain");
  assert.deepEqual(read(), { commits: 1, files: 2, add: 2, del: 1 });
  const tab = diffTab({ branch: "feat", checkout: base }), diff = sh(tab.argv);
  assert.equal(tab.name, "Diff: feat");
  assert.equal(tab.folder, base);
  assert.match(diff, /^\+3$/m);
  assert.match(diff, /^\+new$/m);
  assert.doesNotMatch(diff, /todo\.md|inner/);
  assert.equal(git("status", "--porcelain"), status);
  // The remote's default branch comes before a local main.
  git("update-ref", "refs/remotes/origin/main", "feat");
  assert.equal(read().commits, 0);
});

test("the branch's pull request and its checks", () => {
  const url = "https://github.com/acme/shop/pull/42";
  const pr = (statusCheckRollup, state = "OPEN") => parsePr(JSON.stringify({ number: 42, url, state, statusCheckRollup }));
  const run = (name, conclusion, startedAt = "2026-01-01T10:00:00Z") =>
    ({ workflowName: "ci", name, status: conclusion ? "COMPLETED" : "IN_PROGRESS", conclusion: conclusion ?? "", startedAt });
  assert.deepEqual(pr([]), { number: 42, url, state: null });
  assert.equal(pr([run("test", "SUCCESS"), run("deploy", "SKIPPED")]).state, "passed");
  assert.equal(pr([run("test", "SUCCESS"), run("lint")]).state, "running");
  assert.equal(pr([run("test", "TIMED_OUT"), run("lint")]).state, "failed");
  // Run again: only the last run counts, in any order.
  assert.equal(pr([run("test", "SUCCESS", "2026-01-01T11:00:00Z"), run("test", "FAILURE")]).state, "passed");
  // Commit statuses from other CI.
  assert.equal(pr([{ context: "ci/circle", state: "PENDING" }]).state, "running");
  assert.equal(pr([{ context: "ci/circle", state: "ERROR" }]).state, "failed");
  assert.equal(pr([{ context: "ci/circle", state: "SUCCESS" }]).state, "passed");
  assert.equal(pr([run("test", "FAILURE")], "MERGED").state, "merged");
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
