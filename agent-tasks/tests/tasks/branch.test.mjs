// node --test agent-tasks/tests/tasks/branch.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CHANGES, diffTab, leadsBranch, parseChanges, prAlert, wantsPr } from "../../mods/agent-tasks/tasks/branch.js";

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

test("pull requests are read for every branch but the main one", () => {
  assert.equal(wantsPr({ branch: "feat/export" }), true);
  assert.equal(wantsPr({ branch: "main" }), false);
  assert.equal(wantsPr({ branch: null }), false);
});

test("what a folded task says about its pull request", () => {
  const alert = (state, conflicts) => prAlert({ number: 42, state, conflicts });
  assert.deepEqual(alert("failed", false), { text: "CI failed", tip: "Checks failed on #42" });
  assert.deepEqual(alert("passed", true), { text: "Conflicts", tip: "#42 has conflicts with its base branch" });
  assert.deepEqual(alert("failed", true), { text: "CI failed", tip: "Checks failed on #42, and it has conflicts with its base branch" });
  assert.equal(alert("passed", false), null);
  assert.equal(prAlert(null), null);
});

test("one task stands for its branch: the first unfinished one, else the done one that changed last", () => {
  const task = (checkout, status, updated) => ({ checkout, branch: `feat${checkout}`, status, updated });
  const first = task("/a", "in-progress", 1), second = task("/a", "open", 2), finished = task("/a", "done", 3);
  const old = task("/b", "done", 1), latest = task("/b", "done", 2);
  const tasks = [first, second, finished, old, latest];
  assert.deepEqual(tasks.filter((x) => leadsBranch(tasks, x)), [first, latest]);
});
