import assert from "node:assert/strict";
import { test } from "node:test";
import { actions, checkoutsIn, details, inProject, lastRun, nextRun, pastRun, problems } from "../../mods/scheduled-tasks/panel/text.js";

process.env.TZ = "Europe/Ljubljana";

const TASK = { name: "example", folder: "/code/app", enabled: true, synced: true, jobError: null, errors: [], next: null, runs: [], text: "---\n---\n/example" };
const RUN = { status: "finished", reason: null, started: "2026-01-05T08:00:00", ended: "2026-01-05T08:02:00" };
const NOW = new Date("2026-01-05T09:00:00"); // A Monday.

test("says when a task runs next", () => {
  const next = (time, now = NOW) => nextRun({ ...TASK, next: new Date(time).toISOString() }, now);
  assert.equal(next("2026-01-05T17:05:00"), "Next: today 17:05");
  assert.equal(next("2026-01-06T08:00:00"), "Next: tomorrow 08:00");
  assert.equal(next("2026-01-11T08:00:00"), "Next: Sun 08:00");
  assert.equal(next("2026-01-12T08:00:00"), "Next: next Mon 08:00");
  // The night of a clock change has 23 hours.
  assert.equal(next("2026-03-29T23:30:00", new Date("2026-03-28T23:45:00")), "Next: tomorrow 23:30");
});

test("says why a task doesn't run", () => {
  assert.equal(nextRun({ ...TASK, enabled: false, synced: false }), "Paused");
  assert.equal(nextRun({ ...TASK, synced: false }), "Not scheduled");
  assert.equal(nextRun({ ...TASK, enabled: false, errors: ["denny: unknown field"] }), "Broken");
  assert.equal(nextRun({ ...TASK, jobError: "node was moved" }), "Not scheduled");
  assert.equal(nextRun(TASK), "Only by hand");
});

test("the last run, with its age once it ended", () => {
  const last = (run) => lastRun({ ...TASK, runs: [{ ...RUN, ...run }] }, NOW);
  assert.equal(lastRun(TASK, NOW), null);
  assert.deepEqual(last({}), { text: "Finished 58m ago", color: "done" });
  assert.deepEqual(last({ status: "failed", ended: "2026-01-02T09:00:00" }), { text: "Failed 3d ago", color: "blocked" });
  assert.deepEqual(last({ status: "needs you", ended: null }), { text: "Needs you", color: "blocked" });
  assert.deepEqual(last({ status: "running", ended: null }), { text: "Running", color: "working" });
});

test("a run that died has no end", () => {
  assert.equal(lastRun({ ...TASK, runs: [{ ...RUN, status: "failed", ended: null }] }, NOW).text, "Failed");
});

test("a past run", () => {
  const past = (run) => pastRun({ ...RUN, ...run }, NOW);
  assert.deepEqual(past({}), { time: "today 08:00", status: "Finished", color: "done", duration: "2m 0s", reason: null });
  assert.deepEqual(past({ status: "failed", reason: "Claude reported an error", ended: "2026-01-05T08:00:42" }),
    { time: "today 08:00", status: "Failed", color: "blocked", duration: "42s", reason: "Claude reported an error" });
  // Claude did not start, so the time of the check says nothing.
  assert.equal(past({ status: "skipped" }).duration, "");
  assert.equal(past({ status: "running", ended: null }).duration, "");
});

test("when a past run started", () => {
  const time = (started, now = NOW) => pastRun({ ...RUN, started }, now).time;
  assert.equal(time("2026-01-04T23:59:00"), "yesterday 23:59");
  assert.equal(time("2025-12-30T08:05:00"), "Tue 08:05");
  assert.equal(time("2025-12-29T08:00:00"), "29 Dec 08:00");
  // The night of a clock change has 23 hours.
  assert.equal(time("2026-03-28T23:30:00", new Date("2026-03-30T00:15:00")), "Sat 23:30");
});

test("run now, and pause or resume", () => {
  const labels = (task) => actions({ ...TASK, ...task }).map(({ label, command }) => [label, command]);
  assert.deepEqual(labels({}), [["Run now", "start"], ["Pause", "disable"], ["Edit", "edit"], ["Delete", "delete"]]);
  assert.deepEqual(labels({ enabled: false }), [["Run now", "start"], ["Resume", "enable"], ["Edit", "edit"], ["Delete", "delete"]]);
});

test("resume enables only the file that was shown", () => {
  assert.deepEqual(actions({ ...TASK, enabled: false, hash: "h1" }).map(({ hash }) => hash), [undefined, "h1", undefined, undefined]);
});

test("only delete asks first", () => {
  assert.deepEqual(actions(TASK).filter(({ confirm }) => confirm).map(({ command }) => command), ["delete"]);
});

test("what a task does", () => {
  const DETAILS = { schedule: { type: "manual" }, permissions: null, model: null, deny: null, check: null, maxLate: null, prompt: "/example" };
  const of = (values) => details({ ...TASK, details: { ...DETAILS, ...values } });
  assert.deepEqual(of({}), [["Schedule", "Only by hand"], ["Folder", "/code/app"], ["Permissions", "Claude's own settings"], ["Prompt", "/example"]]);
  assert.deepEqual(of({ permissions: "auto", model: "sonnet", deny: ["Write", "mcp__example"], check: "test -e x", maxLate: 90 }).slice(2, -1),
    [["Permissions", "auto"], ["Model", "sonnet"], ["Denied", "Write, mcp__example"], ["Check", "test -e x"], ["Max late", "1h 30m"]]);
  assert.equal(of({ maxLate: 180 })[3][1], "3h");
  const schedule = (value) => of({ schedule: value })[0][1];
  const at = (days) => schedule({ type: "days", days, hour: 8, minute: 5 });
  assert.equal(at([0, 1, 2, 3, 4, 5, 6]), "Every day 08:05");
  assert.equal(at([1, 2, 3, 4, 5]), "Weekdays 08:05");
  assert.equal(at([1, 4]), "Mon, Thu 08:05");
  assert.equal(schedule({ type: "hourly", minute: 7 }), "Every hour at :07");
  assert.deepEqual(details({ ...TASK, details: null }), []);
});

test("why an action can't be done now", () => {
  const blocked = (task) => actions({ ...TASK, ...task }).map((action) => action.blocked);
  assert.deepEqual(blocked({ runs: [RUN] }), [null, null, null, null]);
  assert.deepEqual(blocked({ enabled: false }), [null, null, null, null]);
  const running = ["It is running", "Wait until the run is done", "Wait until the run is done", "Wait until the run is done"];
  assert.deepEqual(blocked({ runs: [{ ...RUN, status: "running", ended: null }] }), running);
  assert.deepEqual(blocked({ runs: [{ ...RUN, status: "needs you", ended: null }] }), running);
  assert.deepEqual(blocked({ runs: [{ ...RUN, status: "failed", ended: null }] }), [null, null, null, null]);
  // Enabling and pausing sync the task, so they also work without a job.
  assert.deepEqual(blocked({ synced: false }), ["Run agent-schedule sync first", null, null, null]);
  assert.deepEqual(blocked({ jobError: "node was moved" }), ["Node was moved", null, null, null]);
  // A broken task can be paused and deleted, but not resumed.
  const errors = ["denny: unknown field"];
  assert.deepEqual(blocked({ errors }), ["Fix the task file first", null, null, null]);
  assert.deepEqual(blocked({ errors, enabled: false }), ["Fix the task file first", "Fix the task file first", null, null]);
  // The dialog needs the field lines.
  assert.equal(blocked({ errors, text: "/example" })[2], "Fix the task file by hand first");
});

test("problems", () => {
  const failed = { ...RUN, status: "failed", reason: "denny: unknown field" };
  assert.deepEqual(problems({ ...TASK, runs: [RUN] }), []);
  assert.deepEqual(problems({ ...TASK, runs: [failed] }), [{ text: "Last run failed: denny: unknown field", color: "blocked" }]);
  assert.deepEqual(problems({ ...TASK, errors: ["denny: unknown field"], synced: false, runs: [failed] }), [{ text: "denny: unknown field", color: "blocked" }]);
  assert.equal(problems({ ...TASK, runs: [{ ...failed, status: "skipped" }] })[0].color, "dim");
  assert.match(problems({ ...TASK, synced: false })[0].text, /sync$/);
  assert.deepEqual(problems({ ...TASK, enabled: false, synced: false }), []);
  // Also for a paused task, because Run now needs its job.
  const jobError = { ...TASK, enabled: false, jobError: "node was moved" };
  assert.deepEqual(problems(jobError), [{ text: "Node was moved", color: "blocked" }]);
  assert.equal(problems({ ...jobError, enabled: true, synced: false }).length, 1);
});

test("a task belongs to a project when its folder is in one of its worktrees", () => {
  const checkouts = checkoutsIn("worktree /code/app\nHEAD 1234\nbranch refs/heads/main\n\nworktree /trees/my app\nHEAD 1234\ndetached\n");
  assert.deepEqual(checkouts, ["/code/app", "/trees/my app"]);
  const belongs = (folder) => inProject({ ...TASK, folder }, checkouts);
  assert.deepEqual(["/code/app", "/code/app/docs", "/trees/my app"].map(belongs), [true, true, true]);
  assert.deepEqual(["/code/app-2", "/code", null].map(belongs), [false, false, false]);
});
