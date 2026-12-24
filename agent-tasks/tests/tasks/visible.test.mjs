// node --test agent-tasks/tests/tasks/visible.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { childToReveal, shownIn } from "../../mods/agent-tasks/tasks/visible.js";

const block = (id, mod, more) => ({ id, type: "block", content: { mod }, ...more });
const shown = (node) => shownIn(node, "tasks");

test("the tasks layout: only while its panel is open on Tasks", () => {
  const layout = JSON.parse(readFileSync(new URL("../../layouts/tasks.json", import.meta.url), "utf8"));
  const find = (node, id) => node.id === id ? node : (node.children ?? []).map((c) => find(c, id)).find(Boolean);
  const panel = find(layout, "panel"), body = find(layout, "panel-body");
  panel.hidden = false;
  body.active = "files";
  assert.equal(shown(layout), false);
  body.active = "tasks";
  assert.equal(shown(layout), true);
  panel.hidden = true;
  assert.equal(shown(layout), false);
});

test("any other place in a layout, whatever its ids", () => {
  assert.equal(shown({ type: "row", children: [block("a", "files"), block("b", "agent-tasks")] }), true);
  assert.equal(shown({ type: "row", children: [block("b", "agent-tasks", { hidden: true })] }), false);
  assert.equal(shown({ type: "row", floating: [block("b", "agent-tasks")] }), true);
});

test("a stack without an active child shows its first", () => {
  assert.equal(shown({ type: "stack", children: [block("a", "agent-tasks"), block("b", "files")] }), true);
  assert.equal(shown({ type: "stack", children: [block("a", "files"), block("b", "agent-tasks")] }), false);
});

test("one shown copy is enough", () => {
  assert.equal(shown({ type: "row", children: [block("a", "agent-tasks", { hidden: true }), block("b", "agent-tasks")] }), true);
});

test("another panel of the mod doesn't count, such as the status block that always shows", () => {
  const status = { id: "s", type: "block", content: { mod: "agent-tasks", props: { panel: "status" } } };
  assert.equal(shown(status), null);
  assert.equal(shownIn(status, "status"), true);
});

test("a layout without the mod", () => {
  assert.equal(shown({ type: "row", children: [block("a", "files")] }), null);
  assert.equal(shown(null), null);
});

test("the child of the task list to scroll to for a task that a link unfolded", () => {
  const tasks = ["a", "b", "c", "d"].map((dir) => ({ dir })), open = new Set(["a", "c", "d"]);
  const child = (dir) => childToReveal(tasks, dir, (x) => open.has(x.dir));
  // The children: a, a's body, b, c, c's body, d, d's body.
  assert.equal(child("c"), 4, "its body, so more than the row shows");
  assert.equal(child("d"), 6);
  assert.equal(child("a"), 0, "the row of the first one, so a long body doesn't scroll it away");
  assert.equal(child("gone"), null);
});
