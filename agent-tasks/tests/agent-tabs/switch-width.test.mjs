import assert from "node:assert/strict";
import { test } from "node:test";
import { ICONS, LABELS, switchWidth } from "../../mods/agent-tabs/switch-width.js";

test("the switch loses its labels, then hides, and always leaves 110 px for the active tab", () => {
  assert.deepEqual([Infinity, 525, 524, 212, 211, 0, -50].map(switchWidth), [LABELS, LABELS, ICONS, ICONS, 0, 0, 0]);
  for (let room = 110; room < 1000; room++) assert.ok(room - switchWidth(room) >= 110, `${room}`);
});
