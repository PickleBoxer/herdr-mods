// node --test agent-tasks/tests/tasks/branch.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CHANGES, changesArgs, diffTab, leadsBranch, parseChanges, prAlert, wantsPr } from "../../mods/agent-tasks/tasks/branch.js";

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

test("the changes of a branch that isn't checked out in the task's folder", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "elsewhere-")));
  t.after(() => rmSync(dir, { recursive: true }));
  const git = (repo, ...args) => execFileSync("git", ["-C", join(dir, repo), "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { stdio: "pipe" });
  const commit = (repo, name) => { writeFileSync(join(dir, repo, name), "1\n"); git(repo, "add", name); git(repo, "commit", "-qm", name); };
  for (const repo of ["", "back end", "front"]) { mkdirSync(join(dir, repo), { recursive: true }); git(repo, "init", "-qb", "main"); commit(repo, "a.txt"); }
  const run = (args, env = {}) => { const r = spawnSync("sh", args, { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const task = (branch) => ({ branch, onBranch: false, checkout: dir });
  const read = (branch, folder, env) => parseChanges(run(changesArgs(task(branch), folder), env));
  git("back end", "checkout", "-qb", "feat/x");
  commit("back end", "b.txt");
  writeFileSync(join(dir, "back end/new.txt"), "1\n2\n");
  assert.deepEqual(read("feat/x"), { commits: 1, files: 2, add: 3, del: 0 }, "checked out in a nested repo, with uncommitted work");
  assert.equal(read("feat/x", null, { HOME: dir }), null, "not inside the home folder");
  assert.equal(read("feat"), null, "the start of another branch's name");
  assert.equal(read("missing"), null);
  const diff = run(diffTab(task("feat/x")).argv.slice(1));
  assert.match(diff, /b\.txt/);
  assert.match(diff, /new\.txt/);
  // Not checked out anywhere: only its commits.
  git("back end", "checkout", "-q", "main");
  assert.deepEqual(read("feat/x"), { commits: 1, files: 1, add: 1, del: 0 });
  assert.doesNotMatch(run(diffTab(task("feat/x")).argv.slice(1)), /new\.txt/);
  git("back end", "update-ref", "refs/remotes/origin/feat/x", "feat/x");
  git("back end", "branch", "-qD", "feat/x");
  assert.equal(read("feat/x").commits, 1, "only on the remote");
  // Two repos have it: the one with the pull request, else the first.
  git("front", "checkout", "-qb", "feat/x");
  commit("front", "b.txt");
  commit("front", "c.txt");
  assert.equal(read("feat/x").commits, 1);
  assert.equal(read("feat/x", "front").commits, 2);
  // In a worktree of the task's own repo.
  git("", "worktree", "add", "-qb", "own", "trees/own");
  commit("trees/own", "d.txt");
  assert.deepEqual(read("own"), { commits: 1, files: 1, add: 1, del: 0 });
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
