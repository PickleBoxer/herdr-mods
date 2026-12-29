import assert from "node:assert/strict";
import { test } from "node:test";
import { LATE, MODES, isAdvancedError, usesAdvanced, withValue } from "../../mods/scheduled-tasks/editor/options.js";
import { PERMISSIONS, parseTask } from "../../mods/scheduled-tasks/shared/task-file.js";

test("offers every permission mode, and only allowed limits", () => {
  assert.deepEqual(MODES.map(([mode]) => mode), ["", ...PERMISSIONS]);
  for (const [limit] of LATE.slice(1)) {
    assert.deepEqual(parseTask(`---\nfolder: ~/a\nschedule: manual\nmax_late: ${limit}\n---\nHi`).errors, []);
  }
});

test("keeps a value from the file that is not in the menu", () => {
  assert.deepEqual(withValue(LATE, "45m").at(-1), ["45m", "45m"]);
  assert.equal(withValue(LATE, "3h"), LATE);
  assert.equal(withValue(LATE, ""), LATE);
});

test("shows the advanced settings of a task that uses one", () => {
  const none = { folder: "~/a", schedule: "manual", deny: "", check: "", max_late: "" };
  assert.equal(usesAdvanced(none), false);
  for (const key of ["deny", "check", "max_late"]) assert.equal(usesAdvanced({ ...none, [key]: "x" }), true);
});

test("knows whether an error is about an advanced setting", () => {
  assert.equal(isAdvancedError("schedule: missing\ndeny: must be a list"), true);
  assert.equal(isAdvancedError("schedule: missing\nthe prompt is missing"), false);
});
