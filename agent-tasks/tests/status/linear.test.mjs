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
  assert.match(r.file("args"), /assignedIssues.*state { name type color }.*hasNextPage/s);
});

test("takes the key from direnv", (t) => {
  const r = run(t, { curl: CURL, direnv: 'shift 2; LINEAR_API_KEY=from_direnv exec "$@"' });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.file("stdin"), /from_direnv/);
});

test("no key", (t) => {
  assert.deepEqual(parseLinear(run(t, { curl: CURL })), { key: false, issues: [], named: [], attached: [], more: false, error: null });
});

test("issues", () => {
  const node = { id: "u-1", previousIdentifiers: ["OLD-9"], identifier: "ENG-1", title: "One", url: "https://linear.app/a/issue/ENG-1", branchName: "eng-1-one", priority: 2, state: { name: "Todo", type: "unstarted", color: "#e2e2e2" } };
  const issue = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"], title: "One", url: node.url, branch: "eng-1-one", priority: 2, state: "Todo", type: "unstarted", color: "#e2e2e2" };
  const viewer = { assignedIssues: { nodes: [node] } };
  assert.deepEqual(parseLinear(ok({ data: { viewer } })), { key: true, error: null, issues: [issue], named: [], attached: [], more: false });
  assert.deepEqual(parseLinear(ok({ data: { viewer, issues: { nodes: [node] } } })).named, [issue]);
  const links = [{ url: "https://github.com/Acme/Shop/pull/42", issue: node }, { url: "https://github.com/acme/shop/issues/7", issue: node }];
  assert.deepEqual(parseLinear(ok({ data: { viewer, attachments: { nodes: links } } })).attached, [{ pull: "acme/shop#42", url: links[0].url, issue }], "only pull requests");
  const own = { ...node, attachments: { nodes: links.map(({ url }) => ({ url })) } };
  assert.deepEqual(parseLinear(ok({ data: { viewer: { assignedIssues: { nodes: [own] } } } })),
    { key: true, error: null, issues: [issue], named: [], attached: [{ pull: "acme/shop#42", url: links[0].url, issue }], more: false }, "those of your open issues");
  const cut = { assignedIssues: { nodes: [node], pageInfo: { hasNextPage: true } } };
  assert.equal(parseLinear(ok({ data: { viewer: cut } })).more, true);
});

test("asks for issues by key and by pull request, and skips what isn't a key", () => {
  const variables = (...args) => JSON.parse(linearArgs(...args).at(-1)).variables;
  const urls = ["https://github.com/acme/shop/pull/42"];
  assert.deepEqual(variables(["ENG-1", "OPS-7", "eng-3", "x"], urls), { ids: ["ENG-1", "OPS-7"], urls });
  assert.deepEqual(variables(), { ids: [], urls: [] });
});

test("errors", () => {
  const error = (r) => parseLinear(r).error;
  assert.equal(error(ok({ errors: [{ message: "x", extensions: { userPresentableMessage: "Wrong key" } }] })), "Wrong key");
  assert.equal(error({ code: 6, stdout: "", stderr: "curl: (6) Could not resolve host\n" }), "curl: (6) Could not resolve host");
  assert.equal(error({ code: 0, stdout: "<html>", stderr: "" }), "Linear's answer isn't JSON");
  assert.equal(error(ok({ data: null })), "Linear's answer has no issues");
});
