import assert from "node:assert/strict";
import { test } from "node:test";
import { exampleMessage } from "../../mods/agent-tasks/settings/example.js";
import { PROMPTS as PULLS } from "../../mods/agent-tasks/shared/pull-jobs.js";
import { PROMPTS as TASKS } from "../../mods/agent-tasks/shared/task-agents.js";

test("the example is the whole message with the typed text, for every prompt", () => {
  for (const { id } of TASKS) assert.match(exampleMessage(id, " Plan first.\n"), /^Continue the task in \S+\/\. Plan first\.$/);
  for (const { id } of PULLS)
    assert.match(exampleMessage(id, "Look at {url}."), /https:\/\/github\.com\/acme\/shop\/pull\/42.* Look at https:\/\/github\.com\/acme\/shop\/pull\/42\.$/);
});

test("an empty field shows the default text, as an agent would get it", () => {
  for (const { id, text } of [...TASKS, ...PULLS]) assert.equal(exampleMessage(id, "  "), exampleMessage(id, text));
});
