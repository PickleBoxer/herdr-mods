// node --test agent-tasks/tests/shared/ago.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { ago } from "../../mods/agent-tasks/shared/ago.js";

test("how long ago", () => {
  const now = 1_700_000_000_000, m = 60_000;
  assert.deepEqual([-5 * m, 0, m, 59 * m, 60 * m, 1439 * m, 1440 * m, 4000 * m].map((x) => ago(now - x, now)),
    ["just now", "just now", "1m ago", "59m ago", "1h ago", "23h ago", "1d ago", "2d ago"]);
});
