import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { TEMPLATES, newTask, templateTime } from "../../mods/scheduled-tasks/panel/templates.js";
import { isTaskName, parseTask, readFields, writeFields } from "../../mods/scheduled-tasks/shared/task-file.js";

const byName = (name) => TEMPLATES.find((template) => template.name === name);

test("every template is a paused task that only needs a folder", () => {
  for (const template of TEMPLATES) {
    const { suggested, folder, text } = newTask(template, "/code/app");
    const { task, errors } = parseTask(writeFields(text, { folder }));
    assert.deepEqual(errors, [], template.name);
    assert.equal(task.enabled, false);
    assert.ok(isTaskName(suggested), suggested);
    assert.ok(existsSync(new URL(`../../mods/scheduled-tasks/icons/${template.icon}.svg`, import.meta.url)), template.icon);
  }
  assert.equal(new Set(TEMPLATES.map(({ name }) => name)).size, TEMPLATES.length);
});

test("no template can edit files, and none waits for a question", () => {
  for (const template of TEMPLATES) {
    const { deny, permissions } = readFields(newTask(template, null).text);
    assert.deepEqual([deny, permissions], ["Edit, Write", "auto"]);
  }
});

test("says when a template runs", () => {
  assert.equal(templateTime(byName("daily-briefing")), "Weekdays 08:00");
  assert.equal(templateTime(byName("weekly-review")), "Fri 16:00");
  assert.equal(templateTime(byName("failing-checks")), "Every hour at :00");
});
