// node --test agent-tasks/tests/settings/prompts.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, flagChanges, startedAgent } from "../../mods/agent-tasks/settings/prompts.js";

const prompts = [{ id: "startIssue", text: "Read the issue." }, { id: "fixCi", text: "Fix it." }];

test("saves only the prompts that differ from what is saved", () => {
  assert.deepEqual(changes(prompts, {}, { startIssue: " Plan first.\n", fixCi: "Fix it." }), { startIssue: "Plan first." });
  assert.deepEqual(changes(prompts, { startIssue: "Plan first." }, { startIssue: "Plan first.", fixCi: "Fix it." }), {});
});

test("the default text or an empty field removes a saved prompt", () => {
  const saved = { startIssue: "Plan first.", fixCi: "Ask me." };
  assert.deepEqual(changes(prompts, saved, { startIssue: "Read the issue.", fixCi: "  " }), { startIssue: null, fixCi: null });
});

test("saves only flags that changed, and an empty field removes them", () => {
  assert.deepEqual(flagChanges({ claude: "-a", pi: "-x" }, { claude: " -a ", pi: " ", codex: "", gemini: "-y" }), { pi: null, gemini: "-y" });
});

test("shows the agent that starts", () => {
  const known = ["pi", "claude", "codex"].map((key) => ({ key, installed: key !== "codex" }));
  assert.deepEqual(["pi", "codex", null].map((picked) => startedAgent(known, picked).key), ["pi", "claude", "claude"]);
  assert.equal(startedAgent([], null), null);
});
