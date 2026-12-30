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
  ];
  const written = changes.map((change) => saved("daily 08:00", change));
  assert.deepEqual(written, ["manual", "weekdays 08:00", "mon 08:00", "hourly :00", "daily 07:30", "hourly :05"]);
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
