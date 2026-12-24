// node --test agent-tasks/tests/status/settings.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSettings, patched, splitFlags } from "../../mods/agent-tasks/status/settings.js";

test("reads the changed prompts, also without a file", () => {
  assert.deepEqual(parseSettings(null), { prompts: {}, agent: null, flags: {}, editBeforeStart: false, args: {} });
  assert.deepEqual(parseSettings('{"prompts":{"startIssue":"Plan first.","fixCi":3}}').prompts, { startIssue: "Plan first." });
  assert.deepEqual(parseSettings('{"prompts":[]}').prompts, {});
});

test("refuses a broken file", () => {
  assert.throws(() => parseSettings("{"));
  assert.throws(() => parseSettings("[]"), /object/);
  assert.throws(() => patched("{", { prompts: { startIssue: "Plan first." } }));
});

test("saves a prompt and keeps the rest of the file", () => {
  const text = patched('{"later":1,"prompts":{"fixCi":"Ask me."}}', { prompts: { startIssue: "Plan first." } });
  assert.deepEqual(JSON.parse(text), { later: 1, prompts: { fixCi: "Ask me.", startIssue: "Plan first." } });
  assert.deepEqual(JSON.parse(patched(null, { prompts: { startIssue: "Plan first." } })), { prompts: { startIssue: "Plan first." } });
});

test("null removes a prompt, so its default counts again", () => {
  assert.deepEqual(JSON.parse(patched('{"prompts":{"fixCi":"Ask me.","startIssue":"Plan first."}}', { prompts: { startIssue: null } })), { prompts: { fixCi: "Ask me." } });
});

test("splits flags at spaces, but not in quotes", () => {
  assert.deepEqual(splitFlags("  --model opus  --name 'my agent' --a=\"b c\" ''"), ["--model", "opus", "--name", "my agent", "--a=b c", ""]);
  assert.deepEqual(splitFlags(" "), []);
  assert.throws(() => splitFlags("--name 'my agent"), /without a second one/);
});

test("saves the agent and its flags, and null removes them", () => {
  const text = patched('{"prompts":{"fixCi":"Ask me."},"flags":{"pi":"-x"}}', { agent: "claude", flags: { claude: "--permission-mode plan" } });
  assert.deepEqual(parseSettings(text), { prompts: { fixCi: "Ask me." }, agent: "claude", flags: { pi: "-x", claude: "--permission-mode plan" }, editBeforeStart: false,
    args: { pi: ["-x"], claude: ["--permission-mode", "plan"] } });
  assert.deepEqual(JSON.parse(patched(text, { agent: null, flags: { claude: null, pi: null } })), { prompts: { fixCi: "Ask me." }, flags: {} });
  assert.equal(JSON.parse(patched(text, { prompts: {} })).agent, "claude");
  assert.throws(() => patched(text, { flags: { claude: '"' } }), /without a second one/);
});

test("saves whether the message shows first", () => {
  const text = patched('{"agent":"pi"}', { editBeforeStart: true });
  assert.equal(parseSettings(text).editBeforeStart, true);
  assert.equal(parseSettings(patched(text, { agent: "claude" })).editBeforeStart, true);
  assert.deepEqual(JSON.parse(patched(text, { editBeforeStart: false })), { agent: "pi" });
});
