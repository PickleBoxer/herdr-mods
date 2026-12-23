// node --test agent-tasks/mods/linear/issues.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { byState, startTab } from "./issues.js";

test("started first, backlog and unknown types last, urgent before no priority", () => {
  const issue = (id, state, type, priority = 0) => ({ id, state, type, priority });
  const groups = byState([
    issue("A-1", "Odd", "new"), issue("A-2", "Backlog", "backlog"), issue("A-3", "Todo", "unstarted"),
    issue("A-4", "Todo", "unstarted", 1), issue("A-5", "In Review", "started", 3), issue("A-6", "Todo", "unstarted", 4),
  ]);
  assert.deepEqual(groups.map((g) => [g.state, g.issues.map((i) => i.id)]),
    [["In Review", ["A-5"]], ["Todo", ["A-4", "A-6", "A-3"]], ["Backlog", ["A-2"]], ["Odd", ["A-1"]]]);
});

test("starts an agent on an issue", () => {
  const issue = { id: "ENG-1", title: "Export orders", url: "https://linear.app/a/issue/ENG-1" };
  const agent = (key, installed) => ({ key, installed, run: [key] });
  const tab = startTab(issue, "/repo", [agent("pi", true), agent("claude", true)]);
  assert.deepEqual([tab.name, tab.folder, tab.argv], ["ENG-1 Export orders", "/repo", ["claude"]]);
  assert.match(tab.task, /^Work on Linear issue ENG-1: Export orders\nhttps:\/\/linear\.app\/a\/issue\/ENG-1\n/);
  assert.deepEqual(startTab(issue, "/repo", [agent("claude", false), agent("pi", true)]).argv, ["pi"]);
  assert.equal(startTab(issue, "/repo", [agent("claude", false)]), null);
});
