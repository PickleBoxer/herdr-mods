import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isShown } from "../../mods/scheduled-tasks/panel/shown.js";

const tasksLayout = () => JSON.parse(readFileSync(new URL("../../../agent-tasks/layouts/tasks.json", import.meta.url), "utf8"));
const find = (node, id) => node.id === id ? node : (node.children ?? []).map((c) => find(c, id)).find(Boolean);

test("the tasks layout: shown only while the side panel is open on it", () => {
  const layout = tasksLayout(), panel = find(layout, "panel"), body = find(layout, "panel-body");
  assert.equal(isShown(layout), false);
  panel.hidden = false;
  body.active = "scheduled";
  // The button of the tab bar shows it. Hidden keeps the layout working for people without this mod.
  assert.equal(find(layout, "scheduled").hidden, true);
  find(layout, "scheduled").hidden = false;
  assert.equal(isShown(layout), true);
  body.active = "tasks";
  assert.equal(isShown(layout), false);
  body.active = "scheduled";
  panel.hidden = true;
  assert.equal(isShown(layout), false);
});

test("in any other place of a layout", () => {
  const block = { id: "a", type: "block", content: { mod: "scheduled-tasks" } };
  assert.equal(isShown({ type: "row", children: [block] }), true);
  assert.equal(isShown({ type: "row", floating: [block] }), true);
  assert.equal(isShown({ type: "stack", children: [{ id: "b", type: "block" }, block] }), false);
  assert.equal(isShown(null), false);
});
