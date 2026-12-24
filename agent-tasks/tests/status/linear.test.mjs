// node --test agent-tasks/tests/status/linear.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { linearArgs, parseLinear } from "../../mods/agent-tasks/status/linear.js";

const ok = (answer) => ({ code: 0, stdout: JSON.stringify(answer), stderr: "" });

// Runs linearArgs with fake programs first on the PATH.
function run(t, programs, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "linear-"));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const [name, body] of Object.entries({ direnv: "exit 1", ...programs })) {
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  const r = spawnSync("sh", linearArgs(), { cwd: dir, encoding: "utf8", env: { PATH: `${dir}:/usr/bin:/bin`, OUT: dir, ...env } });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, file: (name) => readFileSync(join(dir, name), "utf8") };
}

const CURL = `printf '%s\\n' "$@" > "$OUT/args"; cat > "$OUT/stdin"; echo '{}'`;

test("sends the key through stdin, never as an argument", (t) => {
  const r = run(t, { curl: CURL }, { LINEAR_API_KEY: "lin_secret" });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.file("stdin"), 'header = "Authorization: lin_secret"\n');
  assert.doesNotMatch(r.file("args"), /lin_secret/);
  assert.match(r.file("args"), /assignedIssues.*hasNextPage/s);
});

test("takes the key from direnv", (t) => {
  const r = run(t, { curl: CURL, direnv: 'shift 2; LINEAR_API_KEY=from_direnv exec "$@"' });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.file("stdin"), /from_direnv/);
});

test("no key", (t) => {
  assert.deepEqual(parseLinear(run(t, { curl: CURL })), { key: false, issues: [], named: [], more: false, error: null });
});

test("issues", () => {
  const node = { identifier: "ENG-1", title: "One", url: "https://linear.app/a/issue/ENG-1", branchName: "eng-1-one", priority: 2, state: { name: "Todo", type: "unstarted" } };
  const issue = { id: "ENG-1", title: "One", url: node.url, branch: "eng-1-one", priority: 2, state: "Todo", type: "unstarted" };
  const viewer = { assignedIssues: { nodes: [node] } };
  assert.deepEqual(parseLinear(ok({ data: { viewer } })), { key: true, error: null, issues: [issue], named: [], more: false });
  assert.deepEqual(parseLinear(ok({ data: { viewer, issues: { nodes: [node] } } })).named, [issue]);
  const cut = { assignedIssues: { nodes: [node], pageInfo: { hasNextPage: true } } };
  assert.equal(parseLinear(ok({ data: { viewer: cut } })).more, true);
});

test("asks for named issues by team, and skips what isn't a key", () => {
  const variables = (ids) => JSON.parse(linearArgs(ids).at(-1)).variables;
  assert.deepEqual(variables(["ENG-1", "OPS-7", "ENG-2", "eng-3", "x"]), { any: true, named: { or: [
    { team: { key: { eq: "ENG" } }, number: { in: [1, 2] } }, { team: { key: { eq: "OPS" } }, number: { in: [7] } }] } });
  // Without keys the filter is empty and matches every issue, so it must not be asked.
  assert.equal(variables([]).any, false);
});

test("errors", () => {
  const error = (r) => parseLinear(r).error;
  assert.equal(error(ok({ errors: [{ message: "x", extensions: { userPresentableMessage: "Wrong key" } }] })), "Wrong key");
  assert.equal(error({ code: 6, stdout: "", stderr: "curl: (6) Could not resolve host\n" }), "curl: (6) Could not resolve host");
  assert.equal(error({ code: 0, stdout: "<html>", stderr: "" }), "Linear's answer isn't JSON");
  assert.equal(error(ok({ data: null })), "Linear's answer has no issues");
});
