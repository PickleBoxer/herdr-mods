// node --test agent-tasks/tests/shared/checkouts.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { WORKTREES, checkoutAt, parseWorktrees } from "../../mods/agent-tasks/shared/checkouts.js";

test("reads the worktrees of a bare repo, with a branch only when there is one", (t) => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "work trees ")));
  t.after(() => rmSync(base, { recursive: true }));
  const bare = join(base, "shop.git"), at = (name) => join(base, name);
  const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b", "-c", "commit.gpgsign=false", ...args], { cwd, stdio: "pipe" });
  git(base, "init", "-q", "-b", "main", at("seed"));
  git(at("seed"), "commit", "--allow-empty", "-m", "a");
  git(base, "clone", "-q", "--bare", at("seed"), bare);
  git(bare, "worktree", "add", "-b", "feat/a", at("a"));
  for (const name of ["detached", "rebasing", "gone"]) git(bare, "worktree", "add", "--detach", at(name));
  // Stops at the failing command. It was detached before, so there is no branch to go back to.
  assert.throws(() => git(at("rebasing"), "rebase", "--root", "-x", "false"));
  rmSync(at("gone"), { recursive: true });
  const r = spawnSync("sh", ["-c", `${WORKTREES}\nworktrees "$1"`, "sh", at("a")], { encoding: "utf8" });
  assert.equal(r.stderr, "");
  assert.deepEqual(parseWorktrees(r.stdout).sort((x, y) => x.path.localeCompare(y.path)), [
    { path: at("a"), branch: "feat/a", rebasing: false }, { path: at("detached"), branch: null, rebasing: false },
    { path: at("rebasing"), branch: null, rebasing: true },
  ]);
});

test("a folder is in the deepest checkout around it", () => {
  const list = [{ path: "/r" }, { path: "/r/trees/a" }], at = (cwd) => checkoutAt(list, cwd)?.path;
  assert.equal(at("/r/trees/a/src"), "/r/trees/a");
  assert.equal(at("/r/trees/ab"), "/r");
  assert.equal(at("/r2"), undefined);
  assert.equal(at(null), undefined);
});
