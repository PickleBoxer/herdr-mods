// node --test agent-tasks/tests/status/github.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PR, parsePr, parsePulls, prAfter, pullsAfter, pullsArgs } from "../../mods/agent-tasks/status/github.js";

test("gh gets the folder's account from direnv, else the active one", (t) => {
  const bin = mkdtempSync(join(tmpdir(), "gh-"));
  t.after(() => rmSync(bin, { recursive: true }));
  const program = (name, body) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const account = (args = ["-c", PR]) => {
    const r = spawnSync("sh", args, { cwd: bin, encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin` } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  program("gh", 'echo "${GH_TOKEN:-active} $1 $2"');
  assert.equal(account(), "active pr view");
  program("direnv", "exit 1"); // The .envrc isn't allowed.
  assert.equal(account(), "active pr view");
  program("direnv", 'shift 2; GH_TOKEN=folder exec "$@"');
  assert.equal(account(), "folder pr view");
  assert.equal(account(pullsArgs("is:pr author:@me")), "folder api graphql");
  // The search has spaces and must stay one argument.
  program("gh", 'for last; do :; done; echo "$last"');
  assert.equal(account(pullsArgs("is:pr author:@me")), "q=is:pr author:@me");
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

test("a failed read keeps the last pull request and its time, a branch without one clears it", () => {
  const value = { number: 42, url: "https://github.com/acme/shop/pull/42", state: "passed" }, last = { value, at: 1 };
  const failed = (stderr) => ({ code: 1, stdout: "", stderr });
  assert.deepEqual(prAfter(failed("error connecting to api.github.com"), last, 2), last);
  assert.deepEqual(prAfter(null, last, 2), last); // It timed out, or the machine can't be reached.
  assert.deepEqual(prAfter({ code: 0, stdout: "not JSON", stderr: "" }, last, 2), last);
  assert.deepEqual(prAfter(failed('no pull requests found for branch "main"\n'), last, 2), { value: null, at: 2 });
  const merged = JSON.stringify({ ...value, state: "MERGED", statusCheckRollup: [] });
  assert.deepEqual(prAfter({ code: 0, stdout: merged, stderr: "" }, last, 2), { value: { ...value, state: "merged" }, at: 2 });
});

const node = (more = {}) => ({
  number: 42, title: "Export orders", url: "https://github.com/acme/shop/pull/42", isDraft: false, reviewDecision: "APPROVED",
  mergeable: "MERGEABLE", headRefName: "export", headRepository: { nameWithOwner: "ann/shop" }, repository: { nameWithOwner: "acme/shop" }, author: { login: "ann" },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] }, ...more,
});
const found = (nodes, issueCount = nodes.length, more = {}) =>
  ({ code: 0, stdout: JSON.stringify({ data: { search: { issueCount, nodes } }, ...more }), stderr: "" });
const offline = { code: 1, stdout: "", stderr: "direnv: loading .envrc\nerror connecting to api.github.com\n" };

test("a search's pull requests", () => {
  assert.deepEqual(parsePulls(found([node()], 73)), { count: 73, error: null, pulls: [{
    repo: "acme/shop", source: "ann/shop", number: 42, title: "Export orders", url: "https://github.com/acme/shop/pull/42", author: "ann", branch: "export",
    draft: false, review: "APPROVED", conflicts: false, checks: "passed" }] });
  const pull = (more) => parsePulls(found([node(more)])).pulls[0];
  const checks = (statusCheckRollup) => pull({ commits: { nodes: [{ commit: { statusCheckRollup } }] } }).checks;
  assert.deepEqual(["FAILURE", "ERROR", "PENDING", "EXPECTED"].map((state) => checks({ state })), ["failed", "failed", "running", "running"]);
  assert.equal(checks(null), null);
  assert.equal(pull({ reviewDecision: null }).review, null);
  assert.equal(pull({ mergeable: "CONFLICTING" }).conflicts, true);
  assert.equal(pull({ mergeable: "UNKNOWN" }).conflicts, false); // GitHub still works it out.
  assert.equal(pull({ headRepository: null }).source, null); // A deleted fork.
  assert.equal(pull({ author: null }).author, "ghost"); // A deleted account.
});

test("a search's errors", () => {
  const error = (r) => parsePulls(r).error;
  assert.equal(error(offline), "error connecting to api.github.com");
  assert.equal(error({ code: 4, stdout: "", stderr: "To get started, run: gh auth login\nAlternatively, set GH_TOKEN" }), "gh isn't signed in");
  assert.equal(error({ code: 0, stdout: "<html>", stderr: "" }), "GitHub's answer isn't JSON");
  assert.equal(error({ code: 0, stdout: '{"data":null}', stderr: "" }), "GitHub's answer has no pull requests");
  // gh exits with 1 when GitHub hides a part, such as the checks from a token without that right. The rest still counts.
  const partial = parsePulls({ ...found([node(), null], 2, { errors: [{ message: "Resource not accessible" }] }), code: 1, stderr: "gh: Resource not accessible\n" });
  assert.equal(partial.error, "Resource not accessible");
  assert.deepEqual(partial.pulls.map((x) => x.number), [42]);
});

test("a failed search keeps its last pull requests and the time", () => {
  const first = pullsAfter({ mine: found([node()]), reviews: found([]) }, null, 1);
  assert.deepEqual([first.mine.pulls.length, first.mine.count, first.reviews.count, first.error, first.at], [1, 1, 0, null, 1]);
  const half = pullsAfter({ mine: offline, reviews: found([node({ number: 7 })]) }, first, 2);
  assert.deepEqual([half.mine, half.reviews.pulls[0].number, half.error, half.at], [first.mine, 7, "error connecting to api.github.com", 1]);
  assert.deepEqual(pullsAfter({ mine: found([]), reviews: found([]) }, half, 3), { mine: { pulls: [], count: 0 }, reviews: { pulls: [], count: 0 }, error: null, at: 3 });
  assert.deepEqual(pullsAfter({ mine: offline, reviews: offline }, null, 1).mine, { pulls: [], count: 0 });
  assert.equal(pullsAfter({ mine: offline, reviews: offline }, null, 1).at, null);
});
