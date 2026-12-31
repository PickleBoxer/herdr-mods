import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actions, cardActions, checkoutsIn, details, inProject, lastRun, menuActions, nextRun, pastRun, problems, repeats,
} from "../../mods/scheduled-tasks/panel/text.js";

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
  assert.equal(next("2026-02-03T08:00:00"), "Next: 3 Feb 08:00");
  assert.equal(next("2027-01-05T08:00:00"), "Next: 5 Jan 2027 08:00");
  // The night of a clock change has 23 hours.
  assert.equal(next("2026-03-29T23:30:00", new Date("2026-03-28T23:45:00")), "Next: tomorrow 23:30");
});

test("a task that runs once says how that went", () => {
  const schedule = { type: "once", year: 2026, month: 1, day: 5, hour: 8, minute: 0 };
  const after = (runs, now = NOW) => nextRun({ ...TASK, details: { schedule }, runs: runs.map((run) => ({ ...RUN, ...run })) }, now);
  assert.equal(after([{}]), "Done");
  // A run by hand after a failed one.
  assert.equal(after([{ started: "2026-01-05T08:30:00" }, { status: "failed" }]), "Done");
  assert.equal(after([{ status: "failed" }]), "No next run");
  assert.equal(after([{ status: "running", ended: null }]), "No next run");
  assert.equal(after([]), "Missed: today 08:00");
  assert.equal(after([{ status: "skipped" }]), "Missed: today 08:00");
  // From before its time, so by hand.
  assert.equal(after([{ started: "2026-01-04T08:00:00" }]), "Missed: today 08:00");
  assert.equal(after([], new Date("2026-01-05T08:00:20")), "No next run");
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

test("the menu has the last run between two lines, before delete", () => {
  const menu = (task, opens) => menuActions({ ...TASK, ...task }, opens);
  assert.deepEqual(menu({}, true).map(({ command, line }) => [command, Boolean(line)]),
    [["start", false], ["disable", false], ["edit", false], ["open", true], ["delete", true]]);
  const open = (task, opens) => menu(task, opens)[3].blocked;
  assert.equal(open({ runs: [RUN] }, true), null);
  assert.equal(open({ runs: [RUN] }, false), "It has no conversation to open");
  assert.equal(open({}, false), "No runs yet");
});

test("resume on a card shows the task first, also when it can't be resumed now", () => {
  const card = (task) => cardActions(menuActions({ ...TASK, ...task }, true));
  assert.deepEqual(card({}), menuActions(TASK, true));
  const [, resume] = card({ enabled: false, errors: ["denny: unknown field"] });
  assert.deepEqual(resume, { label: "Resume…", command: "show", blocked: null });
});

test("when a task repeats, but not what the next run already says", () => {
  const of = (schedule) => repeats({ ...TASK, details: { schedule } });
  assert.equal(of({ type: "hourly", minute: 7 }), "Every hour at :07");
  assert.equal(of({ type: "manual" }), null);
  assert.equal(of({ type: "once", year: 2027, month: 1, day: 5, hour: 8, minute: 5 }), null);
  assert.equal(repeats({ ...TASK, details: null }), null);
});

test("what a task does", () => {
  const DETAILS = { schedule: { type: "manual" }, permissions: null, model: null, deny: null, check: null, maxLate: null, prompt: "/example" };
  const of = (values) => details({ ...TASK, details: { ...DETAILS, ...values } });
  assert.deepEqual(of({}), [
    ["Instructions", "/example"], ["Schedule", "Only by hand"], ["Folder", "/code/app"],
    ["Permissions", "Default permissions", "What your own Claude settings say"],
  ]);
  assert.deepEqual(of({ permissions: "auto", model: "sonnet", deny: ["Write", "mcp__example"], check: "test -e x", maxLate: 90 }).slice(3), [
    ["Permissions", "Auto", "Claude decides what is safe to run"], ["Model", "Sonnet"], ["Denied tools", "Write, mcp__example"],
    ["Check first", "test -e x"], ["Skip when late", "More than 1h 30m"],
  ]);
  assert.deepEqual(of({ model: "claude-example-1" })[4], ["Model", "claude-example-1"]);
  assert.equal(of({ maxLate: 180 })[4][1], "More than 3h");
  const schedule = (value) => of({ schedule: value })[1][1];
  const at = (days) => schedule({ type: "days", days, hour: 8, minute: 5 });
  assert.equal(at([0, 1, 2, 3, 4, 5, 6]), "Every day 08:05");
  assert.equal(at([1, 2, 3, 4, 5]), "Weekdays 08:05");
  assert.equal(at([1, 4]), "Mon, Thu 08:05");
  assert.equal(schedule({ type: "hourly", minute: 7 }), "Every hour at :07");
  assert.equal(schedule({ type: "once", year: 2027, month: 1, day: 5, hour: 8, minute: 5 }), "Once, 5 Jan 2027 08:05");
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
