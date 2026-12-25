// node --test agent-tasks/tests/shared/agent.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentArgv, agentToStart, mostUrgent } from "../../mods/agent-tasks/shared/agent.js";

const known = ["pi", "claude", "codex"].map((key) => ({ key, installed: key !== "codex", run: [key] }));

test("the picked agent starts when it's installed, else Claude Code, else the first installed one", () => {
  assert.deepEqual(["pi", "codex", null].map((picked) => agentToStart(known, picked).key), ["pi", "claude", "claude"]);
  assert.equal(agentToStart(known.filter((a) => a.key !== "claude"), null).key, "pi");
  assert.equal(agentToStart([], null), null);
});

test("its flags go after its command", () => {
  const args = { claude: ["--permission-mode", "plan"] };
  assert.deepEqual(agentArgv(known, { agent: "codex", args }), ["claude", "--permission-mode", "plan"]);
  assert.deepEqual(agentArgv(known, { agent: "pi", args }), ["pi"]);
  assert.deepEqual(agentArgv(known, {}), ["claude"]);
  assert.equal(agentArgv([], {}), null);
});

test("the most urgent agent, then the last one that changed", () => {
  const agent = (address, status, since) => ({ address, status, since });
  assert.equal(mostUrgent([agent("1", "idle", 9), agent("2", "working", 1), agent("3", "blocked", 1)]).address, "3");
  assert.equal(mostUrgent([agent("1", "idle", 1), agent("2", "idle", 2)]).address, "2");
  assert.equal(mostUrgent([]), null);
});
