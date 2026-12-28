import assert from "node:assert/strict";
import { test } from "node:test";
import { filtered, grouped, issueAgent, issuePull, pullMark, shownIssue, sorted, startsOpen, taskAgents } from "../../mods/agent-tasks/linear/list.js";
import { kindOf, stateColor } from "../../mods/agent-tasks/shared/issues.js";

const issue = (id, state, type, priority = 0, title = "") => ({ id, uuid: `u-${id}`, previous: [], state, type, priority, title });
const ids = (list) => list.map((x) => x.id);

test("started first, backlog and unknown types last, states together, urgent before no priority", () => {
  assert.deepEqual(ids(sorted([
    issue("A-1", "Odd", "new"), issue("A-2", "Backlog", "backlog"), issue("A-3", "Todo", "unstarted"),
    issue("A-4", "Todo", "unstarted", 1), issue("A-5", "In Review", "started", 3), issue("A-6", "Todo", "unstarted", 4),
    issue("A-7", "In Progress", "started", 1), issue("A-8", "In Progress", "started", 4),
  ])), ["A-7", "A-8", "A-5", "A-4", "A-6", "A-3", "A-2", "A-1"]);
});

test("in progress before in review before blocked, by the state's name, also when a blocked one is more urgent", () => {
  assert.deepEqual(ids(sorted([issue("A-1", "Blocked", "started", 1), issue("A-2", "In Review", "started", 2), issue("A-3", "In Progress", "started")])),
    ["A-3", "A-2", "A-1"]);
});

test("only the state's type and, for started ones, its name decide the kind", () => {
  const kinds = [["In Progress", "started"], ["Code review", "started"], ["Blocked by supplier", "started"], ["Todo", "unstarted"], ["Blocked", "backlog"], ["Triage", "triage"], ["Odd", "new"]];
  assert.deepEqual(kinds.map(([state, type]) => kindOf({ state, type })), ["active", "review", "blocked", "todo", "later", "later", "later"]);
  assert.deepEqual(kinds.map(([state, type]) => startsOpen({ state, type })), [true, true, false, true, false, false, false]);
});

test("a state has its color from Linear's app, a team's own color as it is, and gray without one", () => {
  assert.deepEqual(["#f2c94c", "#FC7840", "#123456", undefined].map((color) => stateColor({ color })), ["#f0bf00", "#f88a3e", "#123456", "#959597"]);
});

test("filters by words in the key, title or state", () => {
  const list = [issue("ENG-1", "In Progress", "started", 0, "Export orders as CSV"), issue("ENG-2", "Todo", "unstarted", 0, "Export invoices")];
  assert.deepEqual(ids(filtered(list, "")), ["ENG-1", "ENG-2"]);
  assert.deepEqual(ids(filtered(list, " csv  EXPORT ")), ["ENG-1"]);
  assert.deepEqual(ids(filtered(list, "eng-2")), ["ENG-2"]);
  assert.deepEqual(ids(filtered(list, "progress")), ["ENG-1"]);
});

test("groups by state, unfolded as the person chose, else by kind, and all while filtering", () => {
  const list = [issue("A-1", "In Progress", "started"), issue("A-2", "Blocked", "started"), issue("A-3", "Todo", "unstarted"), issue("A-4", "Todo", "unstarted")];
  const shown = (...args) => grouped(list, ...args).map((g) => [g.state, g.open, ids(g.issues)]);
  assert.deepEqual(shown(new Map(), ""), [["In Progress", true, ["A-1"]], ["Blocked", false, ["A-2"]], ["Todo", true, ["A-3", "A-4"]]]);
  assert.deepEqual(shown(new Map([["Blocked", true], ["Todo", false]]), "").map((x) => x[1]), [true, true, false]);
  assert.deepEqual(shown(new Map([["Todo", false]]), " a ").map((x) => x[1]), [true, true, true]);
  assert.equal(shown(new Map(), "  ")[1][1], false);
});

test("shows the picked issue, also in a folded state, else the first unfolded one, and none when closed", () => {
  const groups = [{ open: false, issues: [issue("ENG-1")] }, { open: true, issues: [issue("ENG-2"), issue("ENG-3")] }];
  assert.equal(shownIssue(groups, "u-ENG-3").id, "ENG-3");
  assert.equal(shownIssue(groups, "u-ENG-1").id, "ENG-1");
  assert.equal(shownIssue(groups, undefined).id, "ENG-2");
  assert.equal(shownIssue(groups, "u-ENG-9").id, "ENG-2");
  assert.equal(shownIssue(groups, null), null);
  assert.equal(shownIssue([], undefined), null);
});

test("an issue's pull request: an open one linked in Linear, else an open one with its key, else any linked one", () => {
  const issue = (id, uuid, previous = []) => ({ id, uuid, previous });
  const moved = issue("OPS-7", "u-moved", ["ENG-1"]), other = issue("ENG-2", "u-other"), third = issue("ENG-3", "u-third");
  const linear = (more = {}) => ({ issues: [], named: [moved, other, third], attached: [], ...more });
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

test("an issue's pull request has the PRs panel's status, and none when that doesn't list it", () => {
  const url = (n) => `https://github.com/acme/shop/pull/${n}`, eng = { ...issue("ENG-1"), previous: [] };
  const open = { repo: "acme/shop", number: 7, url: url(7), branch: "eng-1-x", title: "", checks: "failed", conflicts: true };
  assert.deepEqual(pullMark(eng, [open], { issues: [eng] }), { url: url(7), name: "acme/shop#7", number: "#7", text: "Checks failed +1", color: "ansi1" });
  assert.deepEqual(pullMark(eng, [], { issues: [eng], attached: [{ pull: "acme/shop#5", url: url(5), issue: eng }] }),
    { url: url(5), name: "acme/shop#5", number: "#5", text: null, color: "dim" });
  assert.equal(pullMark(eng, [], { issues: [eng] }), null);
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

test("the agent on an issue: also the one on a task that names it in Source:, idle ones included", () => {
  const issue = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"] }, other = { id: "ENG-2", uuid: "u-2", previous: [] };
  const task = (slug, source, more) => ({ dir: `/r/.agents/tasks/${slug}`, source, status: "in-progress", branch: "main", ownBranch: false, updated: 1, ...more });
  const agent = (address, status, more) => ({ address, status, since: 2, cwd: "/r", task: null, pull: null, ...more });
  const tasks = [task("a", "ENG-1"), task("b", "OLD-9", { branch: "ana/b", ownBranch: true }), task("c", "ENG-2"), task("d", null)];
  const checkouts = [{ path: "/r", branch: "main" }, { path: "/r/shop", branch: "ana/b" }];
  const on = (issue, ...agents) => issueAgent(issue, agents, taskAgents(tasks, checkouts, agents))?.address ?? null;
  const labelled = agent("t1", "idle", { task: tasks[0].dir }), byBranch = agent("t2", "working", { cwd: "/r/shop" });
  assert.equal(on(issue, labelled), "t1");
  assert.equal(on(issue, byBranch), "t2", "by the task's branch, with an old key");
  assert.equal(on(issue, labelled, byBranch), "t2", "the most urgent of several tasks");
  assert.equal(on(other, labelled, byBranch), null);
  assert.equal(on(issue, agent("t3", "working", { task: tasks[3].dir })), null, "a task without an issue");
});
