import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isShown } from "../../mods/scheduled-tasks/panel/shown.js";

const tasksLayout = () => JSON.parse(readFileSync(new URL("../../../agent-tasks/layouts/tasks.json", import.meta.url), "utf8"));
const find = (node, id) => node.id === id ? node : (node.children ?? []).map((c) => find(c, id)).find(Boolean);

test("the tasks layout: shown only while its page is in place of the terminals", () => {
  const layout = tasksLayout(), stack = find(layout, "main-stack"), page = find(layout, "scheduled-view");
  // Hidden keeps the layout working for people without this mod. The button of the tab bar shows it.
  assert.equal(page.hidden, true);
  assert.equal(isShown(layout), false);
  stack.active = "scheduled";
  assert.equal(isShown(layout), false);
  page.hidden = false;
  assert.equal(isShown(layout), true);
  stack.active = "board";
  assert.equal(isShown(layout), false);
});

test("in any other place of a layout", () => {
  const block = { id: "a", type: "block", content: { mod: "scheduled-tasks" } };
  assert.equal(isShown({ type: "row", children: [block] }), true);
  assert.equal(isShown({ type: "row", floating: [block] }), true);
  assert.equal(isShown({ type: "stack", children: [{ id: "b", type: "block" }, block] }), false);
  assert.equal(isShown(null), false);
});
