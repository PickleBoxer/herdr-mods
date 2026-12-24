// node --test agent-tasks/tests/agent-settings/prompts.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { changes } from "../../mods/agent-settings/prompts.js";

const prompts = [{ id: "startIssue", text: "Read the issue." }, { id: "fixCi", text: "Fix it." }];

test("saves only the prompts that differ from what is saved", () => {
  assert.deepEqual(changes(prompts, {}, { startIssue: " Plan first.\n", fixCi: "Fix it." }), { startIssue: "Plan first." });
  assert.deepEqual(changes(prompts, { startIssue: "Plan first." }, { startIssue: "Plan first.", fixCi: "Fix it." }), {});
});

test("the default text or an empty field removes a saved prompt", () => {
  const saved = { startIssue: "Plan first.", fixCi: "Ask me." };
  assert.deepEqual(changes(prompts, saved, { startIssue: "Read the issue.", fixCi: "  " }), { startIssue: null, fixCi: null });
});
