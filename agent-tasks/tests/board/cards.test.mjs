import assert from "node:assert/strict";
import { test } from "node:test";
import { cardTitle, columns } from "../../mods/agent-tasks/board/cards.js";

const agent = (address, status, since) => ({ address, status, since });
const addresses = (agents) => columns(agents).map((c) => [c.name, c.agents.map((a) => a.address)]);

test("waiting and finished agents need you, working ones are in progress, idle ones have no card", () => {
  assert.deepEqual(addresses([agent("a", "working", 1), agent("b", "idle", 1), agent("c", "done", 1), agent("d", "blocked", 1)]),
    [["Needs you", ["d", "c"]], ["In progress", ["a"]]]);
});

test("within a status, the last changed one comes first, and one without a time last", () => {
  assert.deepEqual(addresses([agent("a", "done", 9), agent("b", "blocked", null), agent("c", "blocked", 1), agent("d", "blocked", 2)]),
    [["Needs you", ["d", "c", "b", "a"]], ["In progress", []]]);
});

test("a name that a person gave wins over the agent's title", () => {
  const program = { name: "Claude Code" }, title = "✳ Export orders";
  assert.equal(cardTitle({ name: "mine", tab: "tab", title, program }), "mine");
  assert.equal(cardTitle({ name: null, tab: "tab", title, program }), "tab");
  assert.equal(cardTitle({ name: null, tab: "2", title, program }), "Export orders");
  assert.equal(cardTitle({ name: null, tab: "Claude Code", title, program }), "Export orders");
  assert.equal(cardTitle({ name: null, tab: "2", title: "✳", program }), "Claude Code");
});
