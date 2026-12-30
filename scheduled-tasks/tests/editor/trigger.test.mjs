import assert from "node:assert/strict";
import { test } from "node:test";
import { readTrigger, toggleDay, triggerError, writeTrigger } from "../../mods/scheduled-tasks/editor/trigger.js";
import { parseTask } from "../../mods/scheduled-tasks/shared/task-file.js";

const saved = (schedule, changes = {}) => writeTrigger({ ...readTrigger(schedule), ...changes });

test("an unchanged schedule stays as it is written, also a wrong one", () => {
  for (const schedule of ["daily 08:00", "weekdays 08:05", "thu,mon 23:59", "sun 00:00", "hourly :15", "manual", "once 2027-01-05 08:00", "daily 8", "monthly 1"]) {
    assert.equal(saved(schedule), schedule);
  }
});

test("a new task starts with every day at 9", () => {
  assert.equal(saved(""), "daily 09:00");
});

test("a wrong schedule shows as its text, until another one is picked", () => {
  assert.equal(readTrigger("monthly 1").trigger, "monthly 1");
  assert.equal(triggerError(readTrigger("monthly 1")), null);
  assert.equal(saved("monthly 1", { trigger: "schedule" }), "daily 09:00");
});

test("every choice in the menus is a schedule that the script takes", () => {
  const changes = [
    { trigger: "manual" }, { repeat: "weekdays" }, { repeat: "days" }, { repeat: "hourly" }, { time: "7:30" }, { repeat: "hourly", minute: "5" },
    { repeat: "once", date: "2027-1-5", time: "7:30" },
  ];
  const written = changes.map((change) => saved("daily 08:00", change));
  assert.deepEqual(written, ["manual", "weekdays 08:00", "mon 08:00", "hourly :00", "daily 07:30", "hourly :05", "once 2027-01-05 07:30"]);
  for (const schedule of written) assert.deepEqual(parseTask(`---\nfolder: ~/a\nschedule: ${schedule}\n---\nHi`).errors, []);
});

test("days are written in the order of the week", () => {
  assert.deepEqual(toggleDay(["mon", "sun"], "wed"), ["mon", "wed", "sun"]);
  assert.deepEqual(toggleDay(["mon", "wed"], "mon"), ["wed"]);
});

test("says what is wrong, only for what shows", () => {
  const error = (changes) => triggerError({ ...readTrigger("daily 08:00"), ...changes });
  assert.equal(error({}), null);
  assert.equal(error({ time: "25:00" }), "The time must be like 08:00");
  assert.equal(error({ repeat: "days", days: [] }), "Choose at least one day");
  assert.equal(error({ repeat: "hourly", time: "", minute: "60" }), "The minute must be 00 to 59");
  assert.equal(error({ trigger: "manual", time: "" }), null);
});

test("a single time starts at tomorrow", () => {
  assert.equal(readTrigger("", new Date("2026-12-31T23:30:00")).date, "2027-01-01");
  assert.equal(readTrigger("daily 08:00", new Date("2026-02-28T08:00:00")).date, "2026-03-01");
  assert.equal(readTrigger("once 2027-01-05 08:00").date, "2027-01-05");
});

test("refuses a single time that has passed, unless the file already has it", () => {
  const now = new Date("2027-01-05T08:00:00"), before = "once 2027-01-05 08:00";
  const error = (changes, was) => triggerError({ ...readTrigger(before), ...changes }, was, now);
  assert.equal(error({ time: "8:01" }), null);
  assert.equal(error({}), "This time has passed");
  assert.equal(error({}, before), null);
  assert.equal(error({ time: "07:59" }, before), "This time has passed");
  for (const date of ["", "tomorrow", "2027-02-30"]) assert.equal(error({ date }), "The date must be a real one, like 2027-01-05");
});
