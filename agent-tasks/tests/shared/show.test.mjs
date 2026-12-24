// node --test agent-tasks/tests/shared/show.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { stepsTo } from "../../mods/agent-tasks/shared/show.js";

const tasksLayout = () => JSON.parse(readFileSync(new URL("../../layouts/tasks.json", import.meta.url), "utf8"));
const find = (node, id) => node.id === id ? node : (node.children ?? []).map((c) => find(c, id)).find(Boolean);

test("the tasks layout: opens the side panel and switches it", () => {
  assert.deepEqual(stepsTo(tasksLayout(), "pulls"), [
    ["layout.show", { id: "panel" }], ["layout.select", { stack: "panel-body", child: "pulls" }]]);
});

test("does nothing for a panel that already shows", () => {
  const layout = tasksLayout();
  find(layout, "panel").hidden = false;
  find(layout, "panel-body").active = "pulls";
  assert.deepEqual(stepsTo(layout, "pulls"), []);
});

test("only switches a side panel that is open on another one", () => {
  const layout = tasksLayout();
  find(layout, "panel").hidden = false;
  find(layout, "panel-body").active = "tasks";
  assert.deepEqual(stepsTo(layout, "pulls"), [["layout.select", { stack: "panel-body", child: "pulls" }]]);
});

test("a stack without an active child shows its first", () => {
  const block = (id, panel) => ({ id, type: "block", content: { mod: "agent-tasks", props: { panel } } });
  const stack = { id: "s", type: "stack", children: [block("a", "linear"), block("b", "pulls")] };
  assert.deepEqual(stepsTo(stack, "linear"), []);
  assert.deepEqual(stepsTo(stack, "pulls"), [["layout.select", { stack: "s", child: "b" }]]);
});

test("null for a layout without the panel", () => {
  assert.equal(stepsTo({ type: "row", children: [{ id: "a", type: "block", content: { mod: "files" } }] }, "pulls"), null);
  assert.equal(stepsTo(null, "pulls"), null);
});
