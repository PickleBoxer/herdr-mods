// node --test agent-tasks/tests/linear/issues.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { TABS, filtered, inTab, issueAgent, shownIssue, sorted } from "../../mods/agent-tasks/linear/issues.js";

const issue = (id, state, type, priority = 0, title = "") => ({ id, uuid: `u-${id}`, previous: [], state, type, priority, title });
const ids = (list) => list.map((x) => x.id);

test("started first, backlog and unknown types last, states together, urgent before no priority", () => {
  assert.deepEqual(ids(sorted([
    issue("A-1", "Odd", "new"), issue("A-2", "Backlog", "backlog"), issue("A-3", "Todo", "unstarted"),
    issue("A-4", "Todo", "unstarted", 1), issue("A-5", "In Review", "started", 3), issue("A-6", "Todo", "unstarted", 4),
    issue("A-7", "In Progress", "started", 1), issue("A-8", "In Progress", "started", 4),
  ])), ["A-7", "A-8", "A-5", "A-4", "A-6", "A-3", "A-2", "A-1"]);
});

test("every issue is in All and in one other tab", () => {
  const tabs = (type) => TABS.map(([id]) => id).filter((id) => inTab({ type }, id));
  assert.deepEqual(["started", "unstarted", "triage", "backlog", "new"].map(tabs),
    [["all", "started"], ["all", "unstarted"], ["all", "later"], ["all", "later"], ["all", "later"]]);
});

test("filters by tab and by words in the key, title or state", () => {
  const list = [issue("ENG-1", "In Progress", "started", 0, "Export orders as CSV"), issue("ENG-2", "Todo", "unstarted", 0, "Export invoices")];
  assert.deepEqual(ids(filtered(list, "all", "")), ["ENG-1", "ENG-2"]);
  assert.deepEqual(ids(filtered(list, "all", " csv  EXPORT ")), ["ENG-1"]);
  assert.deepEqual(ids(filtered(list, "all", "eng-2")), ["ENG-2"]);
  assert.deepEqual(ids(filtered(list, "all", "progress")), ["ENG-1"]);
  assert.deepEqual(ids(filtered(list, "unstarted", "export")), ["ENG-2"]);
});

test("shows the picked issue, else the first, and none when closed", () => {
  const list = [issue("ENG-1"), issue("ENG-2")];
  assert.equal(shownIssue(list, "u-ENG-2").id, "ENG-2");
  assert.equal(shownIssue(list, undefined).id, "ENG-1");
  assert.equal(shownIssue(list, "u-ENG-9").id, "ENG-1");
  assert.equal(shownIssue(list, null), null);
  assert.equal(shownIssue([], undefined), null);
});

test("the agent on an issue: by its label, the most urgent first", () => {
  const issue = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"] };
  const agent = (address, label, status) => ({ address, issue: label, status });
  const agents = [agent("1", "u-1", "idle"), agent("2", "u-1", "blocked"), agent("3", "ENG-10", "working"), agent("4", undefined, "working")];
  assert.equal(issueAgent(issue, agents).address, "2");
  assert.equal(issueAgent(issue, agents.slice(2)), null);
  // Agents from before the UUID have the key, and the issue can have moved to another team since.
  for (const old of ["ENG-1", "OLD-9"]) assert.equal(issueAgent(issue, [agent("5", old, "idle")])?.address, "5", old);
});
