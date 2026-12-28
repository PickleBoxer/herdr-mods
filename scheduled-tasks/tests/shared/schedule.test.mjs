import assert from "node:assert/strict";
import { test } from "node:test";
import { minutesLate } from "../../mods/scheduled-tasks/shared/schedule.js";

// Has clock changes on 2026-03-29 (02:00 becomes 03:00) and 2026-10-25 (03:00 becomes 02:00).
process.env.TZ = "Europe/Ljubljana";

const at = (hour, minute = 0, days = [0, 1, 2, 3, 4, 5, 6]) => ({ type: "days", days, hour, minute });
const late = (schedule, now) => minutesLate(schedule, new Date(now));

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
