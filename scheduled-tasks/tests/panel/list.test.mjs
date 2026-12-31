import assert from "node:assert/strict";
import { test } from "node:test";
import { choice, FILTERS, listed, rowStatus, SORTS } from "../../mods/scheduled-tasks/panel/list.js";

const TASK = { folder: "/code/app", enabled: true, synced: true, jobError: null, errors: [], next: null, runs: [], details: { prompt: "/example" } };
const task = (name, more = {}) => ({ ...TASK, name, ...more });
const run = (status, started = "2026-01-05T08:00:00Z") => ({ status, reason: null, started, ended: started });
const names = (tasks, options = {}) => listed(tasks, { text: "", filter: "all", sort: "name", checkouts: [], ...options }).map(({ name }) => name);

test("the search finds a task by its name or prompt", () => {
  const tasks = [task("outdated"), task("review", { details: { prompt: "List OUTDATED docs" } }), task("broken", { details: null })];
  assert.deepEqual(names(tasks, { text: " Outdated " }), ["outdated", "review"]);
  assert.deepEqual(names(tasks, { text: "broken" }), ["broken"]);
  assert.deepEqual(names(tasks, { text: "  " }), ["broken", "outdated", "review"]);
});

test("filters by state and project", () => {
  const tasks = [task("here"), task("off", { enabled: false, synced: false }), task("other", { folder: "/code/other" })];
  assert.deepEqual(names(tasks, { filter: "active" }), ["here", "other"]);
  assert.deepEqual(names(tasks, { filter: "paused" }), ["off"]);
  assert.deepEqual(names(tasks, { filter: "project", checkouts: ["/code/other"] }), ["other"]);
  assert.deepEqual(names(tasks, { filter: "project", checkouts: ["/code/app"], text: "off" }), ["off"]);
});

test("a task needs attention when it can't run or its last run went wrong", () => {
  const tasks = [
    task("broken", { errors: ["denny: unknown field"] }), task("changed", { synced: false }), task("node", { jobError: "node was moved" }),
    task("asks", { runs: [run("needs you")] }), task("failed", { runs: [run("failed"), run("finished")] }),
    task("fine", { runs: [run("finished"), run("failed")] }), task("new"), task("paused", { enabled: false, synced: false }),
    task("skipped", { runs: [{ ...run("skipped"), reason: "check failed" }] }),
  ];
  assert.deepEqual(names(tasks, { filter: "attention" }), ["asks", "broken", "changed", "failed", "node"]);
});

test("sorts by the next run, the last run or the name", () => {
  const tasks = [
    task("a"), task("b", { next: "2026-01-07T08:00:00Z", runs: [run("finished", "2026-01-04T08:00:00Z")] }),
    task("c", { next: "2026-01-06T08:00:00Z", runs: [run("failed", "2026-01-03T08:00:00Z")] }), task("d"),
  ];
  // Tasks without a time come last, by name.
  assert.deepEqual(names(tasks, { sort: "next" }), ["c", "b", "a", "d"]);
  assert.deepEqual(names(tasks, { sort: "last" }), ["b", "c", "a", "d"]);
  assert.deepEqual(names(tasks.toReversed(), { sort: "name" }), ["a", "b", "c", "d"]);
  assert.deepEqual(tasks.map(({ name }) => name), ["a", "b", "c", "d"]);
});

test("a saved choice that is unknown is the first one", () => {
  assert.equal(choice(FILTERS, "project"), "project");
  assert.equal(choice(FILTERS, null), "all");
  assert.equal(choice(SORTS, "toString"), "next");
});

test("the row says what needs attention, else what runs, else when the next task runs", () => {
  const now = new Date("2026-01-05T09:00:00"), next = (time) => new Date(time).toISOString();
  const later = task("later", { next: next("2026-01-06T08:00:00") }), soon = task("soon", { next: next("2026-01-05T17:05:00") });
  const running = task("running", { runs: [run("running")] }), failed = task("failed", { runs: [run("failed")] });
  assert.equal(rowStatus([], now), null);
  assert.equal(rowStatus([task("by-hand")], now), null);
  assert.deepEqual(rowStatus([later], now), { text: "tomorrow 08:00", color: null });
  assert.deepEqual(rowStatus([later, soon], now), { text: "17:05", color: null });
  assert.deepEqual(rowStatus([soon, running], now), { text: "Running", color: "working" });
  assert.deepEqual(rowStatus([running, running], now), { text: "2 running", color: "working" });
  assert.deepEqual(rowStatus([soon, running, failed], now), { text: "1 needs attention", color: "blocked" });
  assert.deepEqual(rowStatus([failed, failed], now), { text: "2 need attention", color: "blocked" });
});
