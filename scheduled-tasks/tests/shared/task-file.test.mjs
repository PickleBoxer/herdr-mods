import assert from "node:assert/strict";
import { test } from "node:test";
import { isTaskName, parseTask, readFields, setEnabled, writeFields } from "../../mods/scheduled-tasks/shared/task-file.js";

const file = (fields, prompt = "/example") => `---\n${fields}\n---\n${prompt}\n`;
const NEEDED = "folder: ~/code/example\nschedule: manual";
const errorsWith = (field) => parseTask(file(`${NEEDED}\n${field}`)).errors;
const schedule = (value) => parseTask(file(`folder: /example\nschedule: ${value}`));

test("reads every field and the prompt", () => {
  const text = file(`folder: ~/code/example
schedule: weekdays 08:05
enabled: true
permissions: auto
model: claude-opus-4-5[1m]
deny: [mcp__example-write, Bash(git push:*)]
check: test ! -e ~/.holiday && echo "a: b"
max_late: 3h`, "First line\n\n---\nlast line");
  const expected = {
    folder: "~/code/example",
    schedule: { type: "days", days: [1, 2, 3, 4, 5], hour: 8, minute: 5 },
    enabled: true,
    permissions: "auto",
    model: "claude-opus-4-5[1m]",
    deny: ["mcp__example-write", "Bash(git push:*)"],
    check: 'test ! -e ~/.holiday && echo "a: b"',
    maxLate: 180,
    prompt: "First line\n\n---\nlast line",
  };
  assert.deepEqual(parseTask(text), { task: expected, errors: [] });
  assert.deepEqual(parseTask(text.replaceAll("\n", "\r\n")), { task: expected, errors: [] });
});

test("a task is paused and has no extra rights or limits by default", () => {
  const { task, errors } = parseTask(file(NEEDED));
  assert.deepEqual(errors, []);
  assert.deepEqual([task.enabled, task.permissions, task.model, task.deny, task.check, task.maxLate], [false, null, null, null, null, null]);
});

test("schedules", () => {
  const parsed = (value) => schedule(value).task.schedule;
  assert.deepEqual(parsed("daily 23:59"), { type: "days", days: [0, 1, 2, 3, 4, 5, 6], hour: 23, minute: 59 });
  assert.deepEqual(parsed("thu,mon 00:00"), { type: "days", days: [1, 4], hour: 0, minute: 0 });
  assert.deepEqual(parsed("hourly :07"), { type: "hourly", minute: 7 });
  assert.deepEqual(parsed("manual"), { type: "manual" });
  assert.deepEqual(parsed("once 2028-02-29 08:05"), { type: "once", year: 2028, month: 2, day: 29, hour: 8, minute: 5 });
  assert.deepEqual(schedule("once 2027-02-29 08:05").errors, ["schedule: has a date that does not exist"]);
  assert.deepEqual(schedule("once 2027-13-01 08:05").errors, ["schedule: has a date that does not exist"]);
  for (const wrong of ["daily", "daily 24:00", "daily 8:00", "daily 08:60", "hourly 08:00", "monday 08:00", "mon, thu 08:00",
    "mon,mon 08:00", "* 08:00", "manual 08:00", "once 08:00", "once 2027-1-5 08:00"]) {
    assert.match(schedule(wrong).errors.join(), /^schedule: must be daily/, wrong);
  }
});

test("a field it doesn't know, or that is set twice, is an error", () => {
  assert.deepEqual(errorsWith("denny: [Write]"), ["denny: unknown field"]);
  assert.deepEqual(errorsWith("constructor: x"), ["constructor: unknown field"]);
  assert.deepEqual(errorsWith("deny: [Write]\ndeny: [Edit]"), ["deny: set twice"]);
  assert.deepEqual(errorsWith("deny:\n  - Write"), ["deny: has no value", 'line 5: must be "field: value"']);
});

test("a bad value is an error", () => {
  for (const wrong of ["enabled: yes", "permissions: bypassPermissions", "permissions: Auto", "model: --continue", "model: opus sonnet", "deny: Write", "deny: []",
    "deny: [Write,]", 'deny: ["Write"]', "deny: [Write] # note", 'check: "exit 1"', "max_late: 0m", "max_late: 3 h", "max_late: 90"]) {
    const errors = errorsWith(wrong);
    assert.equal(errors.length, 1, wrong);
    assert.ok(errors[0].startsWith(`${wrong.split(":")[0]}: `), errors[0]);
  }
  assert.deepEqual(parseTask(file("folder: code\nschedule: manual")).errors, ["folder: must start with / or ~/"]);
});

test("reports everything that is missing", () => {
  assert.deepEqual(parseTask(file("", " ")).errors, ["folder: missing", "schedule: missing", "the prompt is missing"]);
  for (const text of ["", "/example", "---\nfolder: /example\n/example"]) {
    assert.deepEqual(parseTask(text), { task: null, errors: ["must start with fields between two --- lines"] });
  }
});

test("task names", () => {
  assert.ok(["a", "morning-brief_2", "a".repeat(32)].every(isTaskName));
  assert.ok(!["", "A", "a.b", "../a", "a b", "a".repeat(33), "a\n"].some(isTaskName));
});

test("pausing changes only the enabled field", () => {
  const prompt = "enabled: true\n---\n";
  assert.equal(setEnabled(file("enabled: true\nfolder: /a", prompt), false), file("enabled: false\nfolder: /a", prompt));
  assert.equal(setEnabled(file("folder: /a", prompt), true), file("folder: /a\nenabled: true", prompt));
  assert.equal(setEnabled("---\r\nfolder: /a\r\n---\r\nx", true), "---\r\nfolder: /a\r\nenabled: true\r\n---\r\nx");
  assert.equal(setEnabled("no fields", true), "no fields");
});

test("reads the fields as they are written, also wrong or missing ones", () => {
  const none = { folder: "", schedule: "", permissions: "", model: "", deny: "", check: "", max_late: "" };
  assert.deepEqual(readFields(file("folder: ~/a:b\nschedule: never\npermissions: all\ncheck: a: b\nmax_late: 3", "One\n---\nfolder: x")),
    { ...none, folder: "~/a:b", schedule: "never", permissions: "all", check: "a: b", max_late: "3", prompt: "One\n---\nfolder: x" });
  assert.deepEqual(readFields("---\r\nfolder: /a\r\n---\r\nx\r\n"), { ...none, folder: "/a", prompt: "x" });
  for (const text of ["", "no fields", "---\nfolder: /a"]) assert.equal(readFields(text), null);
});

test("writes only what changed", () => {
  const text = "---\nenabled: true\nfolder:   ~/a\nschedule: manual\ndeny: [Write]\n---\n\n\nOld\n\n";
  assert.equal(writeFields(text, readFields(text)), text);
  assert.equal(writeFields(text, { schedule: "daily 08:00" }), text.replace("manual", "daily 08:00"));
  assert.equal(writeFields(text, { prompt: "New $& text\n---\n" }), text.replace("\n\n\nOld\n\n", () => "\nNew $& text\n---\n"));
  assert.equal(writeFields(file("folder: /a"), { schedule: "manual" }), file("folder: /a\nschedule: manual"));
});

test("shows denied tools without brackets, and writes them with", () => {
  const text = file("folder: /a\ndeny: [Edit,  Bash(git push:*)]");
  assert.equal(readFields(text).deny, "Edit,  Bash(git push:*)");
  assert.equal(writeFields(text, readFields(text)), text);
  assert.equal(writeFields(text, { deny: "Edit, Write" }), file("folder: /a\ndeny: [Edit, Write]"));
  assert.equal(writeFields(file("folder: /a"), { deny: "Write" }), file("folder: /a\ndeny: [Write]"));
  assert.equal(readFields(file("deny: Write")).deny, "Write");
});

test("an emptied field is removed, also when it was set twice", () => {
  const text = file("folder: /a\npermissions: auto\ncheck: x\npermissions: manual\ndeny: [Write]", "check: y");
  assert.equal(writeFields(text, { permissions: "", check: "", deny: "" }), file("folder: /a", "check: y"));
});

test("a field without a value stays an error until it gets one", () => {
  const text = file(`${NEEDED}\ndeny:\n  - Write`);
  assert.equal(writeFields(text, readFields(text)), text);
});
