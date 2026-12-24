// node --test agent-tasks/tests/settings/message.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { openingOf, withText } from "../../mods/agent-tasks/settings/message.js";
import { startTab } from "../../mods/agent-tasks/tasks/agents.js";
import { startTab as startIssue } from "../../mods/agent-tasks/linear/issues.js";
import { jobTab, jobsFor } from "../../mods/agent-tasks/pulls/checkouts.js";

const known = [{ key: "claude", installed: true, run: ["claude"] }];
const url = "https://github.com/acme/shop/pull/42", x = { url, title: "A", checks: "failed", review: "CHANGES_REQUESTED", conflicts: true };
const task = { title: "A", slug: "a", checkout: "/r" };

test("every message of the panels keeps its opening and gets the edited text", () => {
  const tabs = [startTab(task, known), startTab(task, known, { url }), startIssue({ id: "ENG-1", title: "A", url: "u" }, "/r", known),
    ...jobsFor(x, null).map((job) => jobTab(job, x, { path: "/r" }, known))];
  assert.equal(tabs.length, 6);
  for (const { task, text } of tabs) {
    assert.equal(openingOf(task, text) + text, task);
    assert.ok(openingOf(task, text).length > 20);
    assert.equal(withText(task, text, " Ask me first.\n"), `${openingOf(task, text)}Ask me first.`);
  }
});

test("only the opening is left without a text", () => {
  const { task: message, text } = startTab(task, known);
  assert.equal(withText(message, text, " "), "Continue the task in .agents/tasks/a/.");
});
