// node --test agent-tasks/tests/linear/issues.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { PROMPTS, TABS, filtered, inTab, issueAgent, namedIssue, shownIssue, sorted, startTab } from "../../mods/agent-tasks/linear/issues.js";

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

test("starts an agent on an issue", () => {
  const issue = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"], title: "Export orders", url: "https://linear.app/a/issue/ENG-1" };
  const agent = (key, installed) => ({ key, installed, run: [key] });
  const tab = startTab(issue, "/repo", [agent("pi", true), agent("claude", true)]);
  assert.deepEqual([tab.name, tab.folder, tab.argv], ["ENG-1 Export orders", "/repo", ["claude"]]);
  assert.deepEqual(tab.labels, { issue: "u-1" });
  assert.match(tab.task, /^Work on Linear issue ENG-1: Export orders\nhttps:\/\/linear\.app\/a\/issue\/ENG-1\n/);
  assert.deepEqual(startTab(issue, "/repo", [agent("claude", false), agent("pi", true)]).argv, ["pi"]);
  assert.equal(startTab(issue, "/repo", [agent("claude", false)]), null);
});

test("your instructions replace the default ones, but not the opening line", () => {
  const issue = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"], title: "Export orders", url: "https://linear.app/a/issue/ENG-1" };
  const known = [{ key: "claude", installed: true, run: ["claude"] }];
  const opening = "Work on Linear issue ENG-1: Export orders\nhttps://linear.app/a/issue/ENG-1\n\n";
  assert.equal(startTab(issue, "/repo", known).task, opening + PROMPTS[0].text);
  assert.equal(startTab(issue, "/repo", known, { prompts: { startIssue: "Read {url} and plan. $&" } }).task, `${opening}Read ${issue.url} and plan. $&`);
});

test("starts the agent you chose with its flags, else the usual one", () => {
  const known = ["pi", "claude", "codex"].map((key) => ({ key, installed: key !== "codex", run: [key] }));
  const args = { claude: ["--permission-mode", "plan"], pi: ["-x"] };
  const argv = (settings) => startTab({ id: "ENG-1", title: "A", url: "u" }, "/r", known, settings).argv;
  assert.deepEqual(argv({ agent: "pi", args }), ["pi", "-x"]);
  assert.deepEqual(argv({ agent: "codex", args }), ["claude", "--permission-mode", "plan"]);
  assert.deepEqual(argv({ agent: null, args: {} }), ["claude"]);
});

test("the agent on an issue: its label, else its start message", () => {
  const issue = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"], title: "Export orders", url: "https://linear.app/a/issue/ENG-1" };
  const { task } = startTab(issue, "/repo", [{ key: "claude", installed: true, run: ["claude"] }]);
  const label = { labels: { issue: "u-1" } }, message = { argv: ["claude", task] };
  assert.deepEqual(namedIssue(label), { issue: "u-1", by: "label" });
  assert.deepEqual(namedIssue(message), { issue: "ENG-1", by: "message" });
  assert.deepEqual(namedIssue({ ...message, labels: { issue: "ENG-2" } }), { issue: "ENG-2", by: "label" });
  assert.equal(namedIssue({ argv: ["claude", "Read ENG-1"] }), null);
  assert.equal(namedIssue(undefined), null);
  const agent = (address, terminal, status) => ({ address, status, ...namedIssue(terminal) });
  const agents = [agent("1", message, "blocked"), agent("2", label, "idle"), agent("3", { labels: { issue: "ENG-10" } }, "working"), agent("4", {}, "working")];
  assert.equal(issueAgent(issue, agents).address, "2", "a label before a message");
  assert.equal(issueAgent(issue, [agents[0], agents[3]]).address, "1");
  assert.equal(issueAgent(issue, agents.slice(2)), null);
  // Agents from before the UUID have the key, and the issue can have moved to another team since.
  for (const old of ["ENG-1", "OLD-9"]) assert.equal(issueAgent(issue, [agent("5", { labels: { issue: old } }, "idle")])?.address, "5", old);
});
