import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { activeIn, isDue, shownIn, stepsTo, stepsToScheduled } from "../../mods/agent-tasks/shared/show.js";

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

test("the page of scheduled-tasks opens in place of the terminals, and not its row in the sidebar", () => {
  const layout = tasksLayout();
  assert.deepEqual(stepsToScheduled(layout), [
    ["layout.select", { stack: "main-stack", child: "scheduled" }], ["layout.show", { id: "scheduled-view" }]]);
  find(layout, "scheduled-view").hidden = false;
  find(layout, "main-stack").active = "board";
  assert.deepEqual(stepsToScheduled(layout), [["layout.select", { stack: "main-stack", child: "scheduled" }]]);
  assert.equal(stepsToScheduled({ type: "row", children: [] }), null);
});

test("which child of a stack shows", () => {
  const layout = tasksLayout();
  assert.equal(activeIn(layout, "main-stack"), "main");
  find(layout, "main-stack").active = "scheduled";
  assert.equal(activeIn(layout, "main-stack"), "scheduled");
  assert.equal(activeIn({ id: "s", type: "stack", children: [{ id: "a" }, { id: "b" }] }, "s"), "a");
  assert.equal(activeIn({ type: "row", children: [] }, "main-stack"), null);
  assert.equal(activeIn(null, "main-stack"), null);
});

test("null for a layout without the panel", () => {
  assert.equal(stepsTo({ type: "row", children: [{ id: "a", type: "block", content: { mod: "files" } }] }, "pulls"), null);
  assert.equal(stepsTo(null, "pulls"), null);
});

const block = (id, mod, more) => ({ id, type: "block", content: { mod }, ...more });
const shown = (node) => shownIn(node, "tasks");

test("the tasks layout: a panel is shown only while the side panel is open on it", () => {
  const layout = tasksLayout(), panel = find(layout, "panel"), body = find(layout, "panel-body");
  panel.hidden = false;
  body.active = "files";
  assert.equal(shown(layout), false);
  for (const name of ["tasks", "linear", "pulls"]) {
    body.active = name;
    assert.deepEqual(["tasks", "linear", "pulls"].filter((x) => shownIn(layout, x)), [name]);
  }
  body.active = "tasks";
  panel.hidden = true;
  assert.equal(shown(layout), false);
});

test("any other place in a layout, whatever its ids", () => {
  assert.equal(shown({ type: "row", children: [block("a", "files"), block("b", "agent-tasks")] }), true);
  assert.equal(shown({ type: "row", children: [block("b", "agent-tasks", { hidden: true })] }), false);
  assert.equal(shown({ type: "row", floating: [block("b", "agent-tasks")] }), true);
});

test("only the first child of a stack without an active one is shown", () => {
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

test("a panel reads what it hasn't read yet, such as after the focus moved while it was hidden", () => {
  assert.equal(isDue("b", undefined, 0, 10, 5), true, "the first time");
  assert.equal(isDue("b", "a", 100, 10, 101), true, "right after a read for another folder");
});

test("a panel reads the same again only when the last read started longer ago than its poll", () => {
  assert.equal(isDue("a", "a", 100, 10, 105), false);
  assert.equal(isDue("a", "a", 100, 10, 110), false);
  assert.equal(isDue("a", "a", 100, 10, 111), true);
});

test("the tasks layout: starts on the terminals, and switches the stack to the board", () => {
  const layout = tasksLayout();
  assert.equal(shownIn(layout, "board"), false);
  assert.deepEqual(stepsTo(layout, "board"), [["layout.select", { stack: "main-stack", child: "board" }]]);
  find(layout, "main-stack").active = "board";
  assert.equal(shownIn(layout, "board"), true);
});
