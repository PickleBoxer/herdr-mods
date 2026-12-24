// node --test agent-tasks/tests/status/settings.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSettings, patched } from "../../mods/status/settings.js";

test("reads the changed prompts, also without a file", () => {
  assert.deepEqual(parseSettings(null), { prompts: {} });
  assert.deepEqual(parseSettings('{"prompts":{"startIssue":"Plan first.","fixCi":3}}'), { prompts: { startIssue: "Plan first." } });
  assert.deepEqual(parseSettings('{"prompts":[]}'), { prompts: {} });
});

test("refuses a broken file", () => {
  assert.throws(() => parseSettings("{"));
  assert.throws(() => parseSettings("[]"), /object/);
  assert.throws(() => patched("{", { startIssue: "Plan first." }));
});

test("saves a prompt and keeps the rest of the file", () => {
  const text = patched('{"later":1,"prompts":{"fixCi":"Ask me."}}', { startIssue: "Plan first." });
  assert.deepEqual(JSON.parse(text), { later: 1, prompts: { fixCi: "Ask me.", startIssue: "Plan first." } });
  assert.deepEqual(JSON.parse(patched(null, { startIssue: "Plan first." })), { prompts: { startIssue: "Plan first." } });
});

test("null removes a prompt, so its default counts again", () => {
  assert.deepEqual(JSON.parse(patched('{"prompts":{"fixCi":"Ask me.","startIssue":"Plan first."}}', { startIssue: null })), { prompts: { fixCi: "Ask me." } });
});
