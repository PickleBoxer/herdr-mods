// node --test agent-tasks/tests/pulls/checkouts.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CHECKOUTS, agentIn, agentOn, checkoutOf, parseCheckouts, parseRepos, pullTask, spaceOf, workplaceOf } from "../../mods/agent-tasks/pulls/checkouts.js";
import { jobTab, jobsFor } from "../../mods/agent-tasks/pulls/jobs.js";

const pull = (more = {}) => ({ repo: "acme/shop", source: "acme/shop", number: 42, branch: "export", title: "Export orders",
  url: "https://github.com/acme/shop/pull/42", checks: "failed", requested: false, ...more });

test("finds every worktree of the repos the folders are in, once", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "checkouts-")));
  t.after(() => rmSync(dir, { recursive: true }));
  const repo = join(dir, "my shop"), git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=a", "-c", "user.email=a@b", ...args], { stdio: "pipe" });
  mkdirSync(join(repo, "src"), { recursive: true });
  git("init", "-b", "main");
  git("commit", "--allow-empty", "-m", "a");
  git("remote", "add", "origin", "https://github.com/Acme/Shop.git");
  git("remote", "add", "fork", "git@github-work.com:me/shop.git");
  git("worktree", "add", "-b", "fix/v1.2", join(dir, "fix"));
  git("config", "branch.fix/v1.2.remote", "fork");
  git("config", "branch.fix/v1.2.merge", "refs/heads/fix/v1.2");
  git("worktree", "add", "--detach", join(dir, "detached"));
  git("worktree", "add", "-b", "gone", join(dir, "gone"));
  rmSync(join(dir, "gone"), { recursive: true });
  const r = spawnSync("sh", ["-c", CHECKOUTS, "sh", join(repo, "src"), join(dir, "fix"), dir, join(dir, "missing")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const remotes = ["acme/shop", "me/shop"], from = join(repo, "src");
  assert.deepEqual(parseCheckouts(r.stdout), [
    { path: repo, branch: "main", rebasing: false, from, remotes, upstream: null },
    { path: join(dir, "detached"), branch: null, rebasing: false, from, remotes, upstream: null },
    { path: join(dir, "fix"), branch: "fix/v1.2", rebasing: false, from, remotes, upstream: { repo: "me/shop", ref: "refs/heads/fix/v1.2" } },
  ]);
  // By folder, also when another one already led to the repo, and in a detached worktree.
  assert.deepEqual(parseRepos(r.stdout), { [from]: remotes, [join(dir, "fix")]: remotes, [dir]: remotes, [join(dir, "missing")]: [] });
});

test("a rebase keeps a worktree's branch, and its agent off the repo around it", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "rebase-")));
  t.after(() => rmSync(dir, { recursive: true }));
  const tree = join(dir, "trees/export");
  const git = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=a", "-c", "user.email=a@b", "-c", "commit.gpgsign=false", ...args], { stdio: "pipe" });
  const commit = (folder, text) => { writeFileSync(join(folder, "f"), text); git("-C", folder, "add", "f"); git("-C", folder, "commit", "-m", text); };
  git("init", "-b", "main");
  git("remote", "add", "origin", "https://github.com/acme/shop.git");
  commit(dir, "a");
  git("worktree", "add", "-b", "export", tree);
  commit(dir, "b");
  commit(tree, "c");
  const agent = { address: "t1", cwd: tree, status: "working" };
  for (const backend of ["--merge", "--apply"]) {
    assert.throws(() => git("-C", tree, "rebase", backend, "main"), /conflict/i);
    const found = parseCheckouts(spawnSync("sh", ["-c", CHECKOUTS, "sh", dir], { encoding: "utf8" }).stdout);
    const own = checkoutOf(pull(), found);
    assert.equal(own?.path, tree, backend);
    assert.equal(agentIn(own, found, [agent]), agent);
    assert.deepEqual(jobsFor(pull(), [], own), [], "no new agent in the middle of a rebase");
    assert.equal(agentIn(checkoutOf(pull({ branch: "main" }), found), found, [agent]), null);
    git("-C", tree, "rebase", "--abort");
  }
});

test("finds the repos directly inside a folder, but not inside the home folder", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "workspace-")));
  t.after(() => rmSync(dir, { recursive: true }));
  const init = (path) => { mkdirSync(path, { recursive: true }); execFileSync("git", ["init", "-q", "-b", "main", path]); };
  for (const path of [dir, join(dir, "back"), join(dir, "front end"), join(dir, "docs/deep")]) init(path);
  const found = (HOME, folder = dir) => parseCheckouts(spawnSync("sh", ["-c", CHECKOUTS, "sh", folder], { encoding: "utf8", env: { ...process.env, HOME } }).stdout)
    .map((c) => [c.path, c.from]);
  assert.deepEqual(found("/home/me"), [[dir, dir], [join(dir, "back"), dir], [join(dir, "front end"), dir]]);
  assert.deepEqual(found(dir), [[dir, dir]]);
  for (const name of ["back", "front end"]) execFileSync("git", ["-C", join(dir, name), "remote", "add", "origin", `https://github.com/acme/${name[0]}.git`]);
  const r = spawnSync("sh", ["-c", CHECKOUTS, "sh", join(dir, "back"), dir], { encoding: "utf8" });
  assert.deepEqual(parseRepos(r.stdout), { [join(dir, "back")]: ["acme/b"], [dir]: ["acme/b", "acme/f"] });
});

test("the agent in a checkout: the one that waits first, never one in a nested worktree", () => {
  const list = [{ path: "/r" }, { path: "/r/trees/a" }], agent = (address, cwd, status, since = 0) => ({ address, cwd, status, since });
  const on = (path, agents) => agentIn({ path }, list, agents)?.address;
  assert.equal(on("/r", [agent("1", "/r/trees/a", "working"), agent("2", "/r2", "working"), agent("3", null, "working")]), undefined);
  assert.equal(on("/r", [agent("1", "/r", "idle"), agent("2", "/r/src", "working"), agent("3", "/r", "blocked")]), "3");
  assert.equal(on("/r/trees/a", [agent("1", "/r/trees/a", "idle", 1), agent("2", "/r/trees/a", "idle", 2)]), "2");
});

test("the agent on a pull request: the labelled one, wherever it is, else the one in its checkout", () => {
  const list = [{ path: "/r" }, { path: "/r/trees/a" }], x = pull();
  const agent = (address, cwd, status, label) => ({ address, cwd, status, pull: label });
  const inside = agent("1", "/r/trees/a", "working"), labelled = agent("2", "/r", "idle", "acme/shop#42"), other = agent("3", "/r", "blocked", "acme/shop#7");
  const on = (checkout, agents) => { const a = agentOn(x, checkout, list, agents); return a && [a.address, a.by]; };
  assert.deepEqual(on(list[1], [inside, labelled, other]), ["2", "label"]);
  assert.deepEqual(on(list[1], [inside, other]), ["1", "folder"]);
  assert.deepEqual(on(null, [inside, labelled]), ["2", "label"]);
  assert.equal(on(null, [inside]), null);
});

test("a job for a branch that isn't checked out starts in the repo's main checkout, and switches first", () => {
  const checkout = (path, branch, ...remotes) => ({ path, branch, rebasing: false, from: "/w", remotes, upstream: null });
  const list = [checkout("/w", "main"), checkout("/w/back", "other", "acme/shop"), checkout("/w/back-2", "fix", "acme/shop"), checkout("/w/front", "main", "acme/web")];
  assert.deepEqual(workplaceOf(pull(), list), { ...list[1], away: true });
  assert.equal(workplaceOf(pull({ branch: "fix" }), list), list[2], "where it is checked out");
  assert.equal(workplaceOf(pull({ repo: "acme/web", source: "me/web" }), list).path, "/w/front", "from a fork that isn't a remote here");
  assert.equal(workplaceOf(pull({ repo: "acme/web", source: null }), list), null, "a deleted fork has no branch to push to");
  assert.equal(workplaceOf(pull({ repo: "acme/api", source: "acme/api" }), list), null);
  const known = [{ key: "claude", installed: true, run: ["claude"] }], [job] = jobsFor(pull(), []);
  const tab = jobTab(job, pull(), workplaceOf(pull(), list), known, { prompts: { fixCi: "Go." } });
  assert.equal(tab.folder, "/w/back");
  assert.equal(tab.task, `Checks failed on ${pull().url}. Its branch isn't checked out in this folder. Before your first edit, switch to it with "gh pr checkout ${pull().url}". `
    + "If uncommitted work is in the way, another agent may be working in this folder or another worktree has the branch, ask me first. Go.");
});

test("a new tab goes to a space with a pane in the checkout, else in its repo", () => {
  const list = [{ path: "/r", from: "/r/src" }, { path: "/r/trees/a", from: "/r/src" }];
  const folders = [{ cwd: "/x", space: "x" }, { cwd: "/r/src", space: "r" }, { cwd: "/r/trees/a/b", space: "a" }];
  assert.equal(spaceOf(list[1], list, folders), "a");
  assert.equal(spaceOf(list[1], list, folders.slice(0, 2)), "r");
  assert.equal(spaceOf(list[0], list, folders), "r");
  assert.equal(spaceOf(list[0], list, []), null);
});

test("the agent on a pull request's task comes after one that names it, and before one in its checkout", () => {
  const list = [{ path: "/w" }, { path: "/w/back" }], agent = (address, cwd, more) => ({ address, cwd, status: "working", pull: null, ...more });
  const inside = agent("in", "/w/back"), onTask = agent("task", "/w"), named = agent("named", "/x", { pull: "acme/shop#42" });
  const on = (agents, task) => { const a = agentOn(pull(), list[1], list, agents, task); return a && [a.address, a.by]; };
  assert.deepEqual(on([inside, onTask, named], onTask), ["named", "label"]);
  assert.deepEqual(on([inside, onTask], onTask), ["task", "task"]);
  assert.deepEqual(on([inside, onTask], null), ["in", "folder"]);
});

test("a pull request's task: the first unfinished one on its branch, else the done one that changed last", () => {
  const task = (branch, status, updated) => ({ branch, status, updated });
  const finished = task("feat", "done", 3), first = task("feat", "in-progress", 1), second = task("feat", "open", 2);
  const old = task("fix", "done", 1), latest = task("fix", "done", 2), main = task("main", "open", 1);
  const tasks = [finished, first, second, old, latest, main], on = (branch) => pullTask({ branch }, tasks);
  assert.equal(on("feat"), first);
  assert.equal(on("fix"), latest);
  assert.equal(on("other"), null);
  assert.equal(on("main"), null, "a fork's main is not this one");
  assert.equal(pullTask({ branch: "feat" }, null), null);
});
