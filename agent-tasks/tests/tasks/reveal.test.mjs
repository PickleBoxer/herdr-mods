// node --test agent-tasks/tests/tasks/reveal.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { childToReveal } from "../../mods/agent-tasks/tasks/reveal.js";

test("the child of the task list to scroll to for a task that a link unfolded", () => {
  const tasks = ["a", "b", "c", "d"].map((dir) => ({ dir })), open = new Set(["a", "c", "d"]);
  const child = (dir) => childToReveal(tasks, dir, (x) => open.has(x.dir));
  // The children: a, a's body, b, c, c's body, d, d's body.
  assert.equal(child("c"), 4, "its body, so more than the row shows");
  assert.equal(child("d"), 6);
  assert.equal(child("a"), 0, "the row of the first one, so a long body doesn't scroll it away");
  assert.equal(child("gone"), null);
});
