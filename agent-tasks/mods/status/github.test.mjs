// node --test agent-tasks/mods/status/github.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PR, parsePr } from "./github.js";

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
