// node --test agent-tasks/mods/linear/issues.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { byState } from "./issues.js";

test("started first, backlog and unknown types last, urgent before no priority", () => {
  const issue = (id, state, type, priority = 0) => ({ id, state, type, priority });
  const groups = byState([
    issue("A-1", "Odd", "new"), issue("A-2", "Backlog", "backlog"), issue("A-3", "Todo", "unstarted"),
    issue("A-4", "Todo", "unstarted", 1), issue("A-5", "In Review", "started", 3), issue("A-6", "Todo", "unstarted", 4),
  ]);
  assert.deepEqual(groups.map((g) => [g.state, g.issues.map((i) => i.id)]),
    [["In Review", ["A-5"]], ["Todo", ["A-4", "A-6", "A-3"]], ["Backlog", ["A-2"]], ["Odd", ["A-1"]]]);
});
