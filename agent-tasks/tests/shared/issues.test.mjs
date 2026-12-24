// node --test agent-tasks/tests/shared/issues.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { branchKeys, isIssue, pullIssue } from "../../mods/agent-tasks/shared/issues.js";

const issue = (id, uuid, previous = []) => ({ id, uuid, previous });
const moved = issue("OPS-7", "u-moved", ["ENG-1"]), other = issue("ENG-2", "u-other"), third = issue("ENG-3", "u-third");
const linear = (more = {}) => ({ issues: [], named: [moved, other, third], attached: [], ...more });
const found = (match) => match && [match.issue.uuid, match.by];

test("a name of an issue: its UUID, its key or an old key", () => {
  assert.deepEqual(["u-moved", "OPS-7", "ENG-1", "ENG-10", undefined].map((name) => isIssue(moved, name)), [true, true, true, false, false]);
});

test("an issue that was saved before issues had a UUID", () => {
  assert.equal(isIssue({ id: "ENG-1" }, "ENG-1"), true);
  assert.equal(isIssue({ id: "ENG-1" }, undefined), false, "an agent without a label");
});

test("the keys in a branch", () => {
  assert.deepEqual(branchKeys("feat/utf-8-ops-7"), ["UTF-8", "OPS-7"]);
  assert.deepEqual(branchKeys("me/eng-12x"), []);
  assert.deepEqual(branchKeys(null), []);
});

test("a pull request's issue: the one it is attached to in Linear, else from its branch", () => {
  const pull = (branch, number = 42) => ({ url: `https://github.com/Acme/Shop/pull/${number}`, branch });
  const on = (x, attached = []) => found(pullIssue(x, linear({ attached })));
  const link = (issue, pull = "acme/shop#42") => ({ pull, issue });
  assert.deepEqual(on(pull("eng-2-x"), [link(third)]), ["u-third", "attachment"], "a link before the branch");
  assert.deepEqual(on(pull("eng-2-x"), [link(third, "acme/shop#7")]), ["u-other", "branch"]);
  assert.deepEqual(on(pull("eng-1-x")), ["u-moved", "branch"]);
  assert.deepEqual(on(pull("eng-1-x"), [link(third), link(moved)]), ["u-moved", "attachment"], "with several, the one in the branch");
  assert.deepEqual(on(pull("export"), [link(third), link(moved)]), ["u-third", "attachment"]);
  assert.equal(on(pull("export")), null);
  assert.equal(pullIssue(pull("eng-2"), null), null);
});
