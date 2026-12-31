import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LATE, MODELS, MODES, PICK_FOLDER, folderOptions, isAdvancedError, movedTo, startRows, usesAdvanced, withValue,
} from "../../mods/scheduled-tasks/editor/options.js";
import { PERMISSIONS, parseTask } from "../../mods/scheduled-tasks/shared/task-file.js";

test("offers every permission mode, and only allowed limits", () => {
  assert.deepEqual(MODES.map(([mode]) => mode), ["", ...PERMISSIONS]);
  for (const [limit] of LATE.slice(1)) {
    assert.deepEqual(parseTask(`---\nfolder: ~/a\nschedule: manual\nmax_late: ${limit}\n---\nHi`).errors, []);
  }
});

test("offers only models that a task can have", () => {
  for (const [model] of MODELS.slice(1)) {
    assert.deepEqual(parseTask(`---\nfolder: ~/a\nschedule: manual\nmodel: ${model}\n---\nHi`).errors, []);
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

test("offers the folders of the spaces, the task's own one and the folder picker", () => {
  const options = folderOptions(["/home/me/code/app", "/srv/site"], "~/notes", "/home/me");
  assert.deepEqual(options, [
    ["~/code/app", "app", "~/code/app"], ["/srv/site", "site", "/srv/site"], ["~/notes", "notes", "~/notes"],
    [PICK_FOLDER, "Choose another folder…"],
  ]);
  assert.deepEqual(folderOptions([], "", "/home/me"), [[PICK_FOLDER, "Choose a folder…"]]);
});

test("the task's folder shows once and keeps its text from the file", () => {
  const values = (value) => folderOptions(["/home/me/code/app"], value, "/home/me").map(([x]) => x);
  assert.deepEqual(values("/home/me/code/app"), ["/home/me/code/app", PICK_FOLDER]);
  assert.deepEqual(values("~/code/app"), ["~/code/app", PICK_FOLDER]);
});

test("the arrow keys go around the ends of a menu, and other keys don't move", () => {
  const from = (at) => ["down", "up", "home", "end", "a", "toString"].map((key) => movedTo(key, at, 3));
  assert.deepEqual(from(0), [1, 2, 0, 2, null, null]);
  assert.deepEqual(from(2), [0, 1, 0, 2, null, null]);
});

test("the arrow keys have nowhere to go in an empty list", () => {
  assert.deepEqual(["down", "up", "home", "end"].map((key) => movedTo(key, 0, 0)), [null, null, null, null]);
});

test("the instructions open with room for the wrapped text, between 6 and 16 rows", () => {
  assert.equal(startRows(""), 6);
  assert.equal(startRows("/example"), 6);
  assert.equal(startRows("a\n".repeat(7)), 8);
  // Three lines that wrap, with an empty one between them.
  assert.equal(startRows(["x".repeat(200), "", "x".repeat(200), "x".repeat(70)].join("\n")), 11);
  assert.equal(startRows("x".repeat(5000)), 16);
});
