// node --test agent-tasks/mods/agent-tasks/branch.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CHANGES, PR, diffTab, parseChanges, parsePr } from "./branch.js";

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

test("gh gets the folder's account from direnv, else the active one", (t) => {
  const bin = mkdtempSync(join(tmpdir(), "gh-"));
  t.after(() => rmSync(bin, { recursive: true }));
  const program = (name, body) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const account = () => {
    const r = spawnSync("sh", ["-c", PR], { cwd: bin, encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin` } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  program("gh", 'echo "${GH_TOKEN:-active} $1 $2"');
  assert.equal(account(), "active pr view");
  program("direnv", "exit 1"); // The .envrc isn't allowed.
  assert.equal(account(), "active pr view");
  program("direnv", 'shift 2; GH_TOKEN=folder exec "$@"');
  assert.equal(account(), "folder pr view");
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
