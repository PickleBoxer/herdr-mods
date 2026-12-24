// node --test agent-tasks/tests/shared/issues.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { isIssue, issuePull, keysIn, listedIssue, pullIssue } from "../../mods/agent-tasks/shared/issues.js";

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

test("only an open issue of yours is in the Linear panel, also by an old key", () => {
  const data = { issues: [moved], named: [moved, other] };
  assert.equal(listedIssue(data, "OPS-7"), moved);
  assert.equal(listedIssue(data, "ENG-1"), moved);
  assert.equal(listedIssue(data, "ENG-2"), null, "only asked for by key, such as a closed one");
  assert.equal(listedIssue(data, null), null);
  assert.equal(listedIssue(null, "OPS-7"), null, "not read yet");
});

test("the keys in a branch or a title", () => {
  assert.deepEqual(keysIn("feat/utf-8-ops-7"), ["UTF-8", "OPS-7"]);
  assert.deepEqual(keysIn("me/eng-12x"), []);
  assert.deepEqual(keysIn("[ENG-2] Export orders, OPS-7: fix"), ["ENG-2", "OPS-7"]);
  assert.deepEqual(keysIn(null), []);
});

test("a pull request's issue: the one it is attached to in Linear, else from its branch, else from its title", () => {
  const pull = (branch, title) => ({ url: "https://github.com/Acme/Shop/pull/42", branch, title });
  const on = (x, attached = []) => found(pullIssue(x, linear({ attached })));
  const link = (issue, pull = "acme/shop#42") => ({ pull, issue });
  assert.deepEqual(on(pull("eng-2-x"), [link(third)]), ["u-third", "attachment"], "a link before the branch");
  assert.deepEqual(on(pull("eng-2-x"), [link(third, "acme/shop#7")]), ["u-other", "branch"]);
  assert.deepEqual(on(pull("eng-1-x")), ["u-moved", "branch"]);
  assert.deepEqual(on(pull("eng-1-x"), [link(third), link(moved)]), ["u-moved", "attachment"], "with several, the one in the branch");
  assert.deepEqual(on(pull("export"), [link(third), link(moved)]), ["u-third", "attachment"]);
  assert.equal(on(pull("export")), null);
  assert.deepEqual(on(pull("export", "ENG-1: export orders")), ["u-moved", "title"]);
  assert.deepEqual(on(pull("eng-2-x", "ENG-3: export orders")), ["u-other", "branch"], "the branch before the title");
  assert.deepEqual(on(pull("feat/utf-8", "ENG-3: export orders")), ["u-third", "title"], "a key in the branch that Linear doesn't know");
  assert.deepEqual(on(pull("export", "ENG-1: export orders"), [link(third)]), ["u-third", "attachment"], "a link before the title");
  assert.deepEqual(on(pull("export", "ENG-1: export orders"), [link(third), link(moved)]), ["u-moved", "attachment"], "with several, the one in the title");
  assert.equal(on(pull("export", "Read UTF-8 files")), null);
  assert.equal(pullIssue(pull("eng-2"), null), null);
});

test("an issue's pull request: an open one linked in Linear, else an open one with its key, else any linked one", () => {
  const pull = (number, branch) => ({ url: `https://github.com/Acme/Shop/pull/${number}`, repo: "Acme/Shop", number, branch, title: "Export" });
  const link = (issue, number) => ({ pull: `acme/shop#${number}`, url: pull(number).url, issue });
  const on = (issue, pulls, attached = []) => issuePull(issue, pulls, linear({ attached }))?.name ?? null;
  const byKey = pull(1, "eng-2-export"), plain = pull(2, "export");
  assert.equal(on(other, [byKey, plain], [link(other, 2)]), "Acme/Shop#2");
  assert.equal(on(other, [plain, byKey], [link(other, 9)]), "Acme/Shop#1", "9 isn't open or isn't yours");
  assert.equal(on(other, [plain], [link(other, 9)]), "acme/shop#9");
  assert.equal(on(moved, [pull(3, "eng-1-export")]), "Acme/Shop#3", "a key from before it moved");
  assert.equal(on(third, [plain], [link(other, 2), link(third, 2)]), "Acme/Shop#2", "one pull request for two issues");
  assert.equal(on(other, [byKey], [link(third, 1)]), null, "Linear links it to another issue");
  assert.equal(on(other, [plain]), null);
  assert.equal(issuePull(other, [plain], null), null);
  assert.equal(issuePull(other, [], linear({ attached: [link(other, 9)] })).url, pull(9).url);
});
