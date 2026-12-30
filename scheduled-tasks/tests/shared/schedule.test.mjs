import assert from "node:assert/strict";
import { test } from "node:test";
import { isOtherYear, minutesLate, nextTime } from "../../mods/scheduled-tasks/shared/schedule.js";

// Has clock changes on 2026-03-29 (02:00 becomes 03:00) and 2026-10-25 (03:00 becomes 02:00).
process.env.TZ = "Europe/Ljubljana";

const at = (hour, minute = 0, days = [0, 1, 2, 3, 4, 5, 6]) => ({ type: "days", days, hour, minute });
const late = (schedule, now) => minutesLate(schedule, new Date(now));
const next = (schedule, now) => nextTime(schedule, new Date(now));

test("minutes since the last time", () => {
  assert.equal(late(at(8), "2026-01-05T08:00:05"), 0);
  assert.equal(late(at(8), "2026-01-05T11:01:00"), 181);
  assert.equal(late(at(8), "2026-01-05T07:00:00"), 23 * 60);
  assert.equal(late({ type: "manual" }, "2026-01-05T08:00:00"), 0);
});

test("a start just before the time is not late", () => {
  assert.equal(late(at(8), "2026-01-05T07:59:59.900"), 0);
  assert.equal(late({ type: "hourly", minute: 0 }, "2026-01-05T07:59:59.900"), 0);
});

test("across midnight, a month and days without a run", () => {
  assert.equal(late(at(23, 30), "2026-02-01T00:30:00"), 60);
  // 2026-01-05 is a Monday.
  assert.equal(late(at(8, 0, [1]), "2026-01-07T08:00:00"), 2 * 24 * 60);
  assert.equal(late(at(8, 0, [1]), "2026-01-12T07:00:00"), 7 * 24 * 60 - 60);
});

test("across a clock change, it counts the time that really passed", () => {
  assert.equal(late(at(23), "2026-03-29T08:00:00"), 8 * 60);
  assert.equal(late(at(23), "2026-10-25T08:00:00"), 10 * 60);
  assert.equal(late(at(8), "2026-03-29T08:10:00"), 10);
  assert.equal(late(at(8), "2026-10-25T08:10:00"), 10);
});

test("hourly", () => {
  assert.equal(late({ type: "hourly", minute: 45 }, "2026-01-05T09:05:00"), 20);
  assert.equal(late({ type: "hourly", minute: 5 }, "2026-01-05T09:05:00"), 0);
});

test("the next time", () => {
  assert.deepEqual(next(at(8), "2026-01-05T07:59:59"), new Date("2026-01-05T08:00:00"));
  assert.deepEqual(next(at(8), "2026-01-05T08:00:00"), new Date("2026-01-06T08:00:00"));
  // 2026-01-30 is a Friday.
  assert.deepEqual(next(at(8, 0, [1, 2, 3, 4, 5]), "2026-01-30T09:00:00"), new Date("2026-02-02T08:00:00"));
  assert.deepEqual(next(at(8, 0, [1]), "2026-01-05T08:00:00"), new Date("2026-01-12T08:00:00"));
  assert.deepEqual(next({ type: "hourly", minute: 45 }, "2026-01-05T09:05:00"), new Date("2026-01-05T09:45:00"));
  assert.deepEqual(next({ type: "hourly", minute: 5 }, "2026-01-05T23:05:00"), new Date("2026-01-06T00:05:00"));
  assert.equal(next({ type: "manual" }, "2026-01-05T08:00:00"), null);
});

test("the next time keeps its hour across a clock change", () => {
  assert.deepEqual(next(at(8), "2026-03-28T09:00:00"), new Date("2026-03-29T08:00:00"));
  assert.deepEqual(next(at(8), "2026-10-24T09:00:00"), new Date("2026-10-25T08:00:00"));
});

const ONCE = { type: "once", year: 2027, month: 1, day: 5, hour: 8, minute: 0 };

test("a single time", () => {
  assert.deepEqual(next(ONCE, "2026-12-30T09:00:00"), new Date("2027-01-05T08:00:00"));
  assert.equal(next(ONCE, "2027-01-05T08:00:00"), null);
  assert.equal(late(ONCE, "2027-01-05T07:59:59.900"), 0);
  assert.equal(late(ONCE, "2027-01-06T08:00:00"), 24 * 60);
});

test("a single time belongs to one year, also when the Mac slept for weeks", () => {
  const other = (now, schedule = ONCE) => isOtherYear(schedule, new Date(now));
  assert.deepEqual(["2026-01-05T08:00:00", "2028-01-05T08:00:00"].map((now) => other(now)), [true, true]);
  assert.deepEqual(["2027-01-05T07:59:59.900", "2027-01-05T08:00:00", "2027-03-01T08:00:00"].map((now) => other(now)), [false, false, false]);
  assert.equal(other("2028-01-05T08:00:00", at(8)), false);
});
