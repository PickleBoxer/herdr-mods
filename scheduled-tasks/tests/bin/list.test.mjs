import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

const DONE = { ended: true, reason: "status", status: "done", turn: 1 };
const FINISHED = { ls: [{ terminals: [] }], run: [{ address: "t1" }], wait: [DONE] };
const RUNNING = { status: "running", reason: null, started: "2026-01-02T08:00:00.000Z", ended: null, terminal: "t1", session: "s1", byHand: false, pid: 99_999_999 };
const ENDED = { ...RUNNING, status: "finished", ended: "2026-01-02T08:02:26.000Z", pid: null };

// A home with the task "example", and its saved status and history.
function setUp(t, { status, history } = {}) {
  const home = fakeHome(t);
  const files = { status: join(home.state, "example.json"), history: join(home.state, "example.history.jsonl") };
  home.writeTask("example");
  if (status) writeFileSync(files.status, JSON.stringify(status));
  if (history) writeFileSync(files.history, history.map((run) => `${JSON.stringify(run)}\n`).join(""));
  const saved = () => ({
    status: existsSync(files.status) ? JSON.parse(readFileSync(files.status, "utf8")) : null,
    history: existsSync(files.history) ? readFileSync(files.history, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [],
  });
  return { ...home, saved };
}

// A process that looks like the task's runner.
function startRunner(t, name) {
  const runner = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)", "agent-schedule", "run", name]);
  t.after(() => runner.kill());
  return runner.pid;
}

test("a finished run is saved with its times, terminal and session", (t) => {
  const { fakeHc, agentSchedule, saved } = setUp(t);
  fakeHc(FINISHED);
  const { out } = agentSchedule("run", "example");
  const { status, history } = saved();
  assert.deepEqual(history, [status]);
  const { started, ended, session, ...rest } = status;
  assert.deepEqual(rest, { status: "finished", reason: null, terminal: "t1", byHand: true, pid: null });
  assert.ok(out.includes(session));
  assert.ok(new Date(started) <= new Date(ended));
});

test("failed and skipped runs are saved with their reason", (t) => {
  const { writeTask, fakeHc, agentSchedule, saved } = setUp(t);
  fakeHc({ ls: [{ terminals: [{ address: "t1", state: "live", status: "working" }] }] });
  agentSchedule("run", "example");
  writeTask("example", { fields: "denny: [Write]" });
  agentSchedule("run", "example");
  assert.deepEqual(saved().history.map((run) => [run.status, run.reason]), [["skipped", "the last run still works"], ["failed", "denny: unknown field"]]);
  assert.equal(saved().status.status, "failed");
});

test("a wrong name saves nothing", (t) => {
  const { state, agentSchedule } = setUp(t);
  assert.equal(agentSchedule("run", "other").code, 1);
  assert.ok(!existsSync(join(state, "other.json")));
});

test("a run that is skipped because the runner is alive leaves its status alone", (t) => {
  const status = { ...RUNNING, pid: startRunner(t, "example") };
  const { fakeHc, hcCalls, agentSchedule, saved } = setUp(t, { status });
  fakeHc(FINISHED);
  assert.equal(agentSchedule("run", "example").out, "example: skipped: the last run still works");
  assert.deepEqual(hcCalls(), []);
  assert.deepEqual(saved().status, status);
  assert.deepEqual(saved().history.map((run) => run.status), ["skipped"]);
  assert.match(agentSchedule("list").out, /^example {2}paused {2}running {2}2026-01-02 08:00$/);
});

test("a run is failed when its runner died, and the next run adds it to the history", (t) => {
  // The second ID belongs to a process that is not the runner of this task.
  for (const run of [{}, { pid: startRunner(t, "example-2") }, { status: "needs you" }]) {
    const { fakeHc, agentSchedule, saved } = setUp(t, { status: { ...RUNNING, ...run } });
    fakeHc(FINISHED);
    assert.match(agentSchedule("list").out, /^example {2}paused {2}failed {2}2026-01-02 08:00 {2}the runner stopped/);
    assert.match(agentSchedule("list", "example").out, /^2026-01-02 08:00 {2}failed .*the runner stopped/);
    agentSchedule("run", "example");
    assert.deepEqual(saved().history.map((run) => run.status), ["failed", "finished"]);
  }
});

test("lists a run that waits for the user", (t) => {
  const { agentSchedule } = setUp(t, { status: { ...RUNNING, status: "needs you", pid: startRunner(t, "example") } });
  assert.match(agentSchedule("list").out, /^example {2}paused {2}needs you {2}2026/);
});

test("the history keeps the last 50 runs", (t) => {
  const history = Array.from({ length: 50 }, (_, i) => ({ ...ENDED, session: `s${i}` }));
  const { fakeHc, agentSchedule, saved } = setUp(t, { history });
  fakeHc(FINISHED);
  agentSchedule("run", "example");
  assert.equal(saved().history.length, 50);
  assert.equal(saved().history[0].session, "s1");
});

test("lists every task, and what is wrong with a broken one", (t) => {
  const { writeTask, tasks, agentSchedule } = setUp(t, { status: ENDED });
  writeTask("broken", { fields: "denny: [Write]" });
  writeTask("new", { fields: "enabled: true" });
  writeFileSync(join(tasks, ".hidden.md"), "");
  assert.deepEqual(agentSchedule("list"), { code: 0, err: "", out: `broken   broken                                  denny: unknown field
example  paused   finished     2026-01-02 08:00
new      enabled  no runs yet` });
});

test("lists the past runs of a task, the newest first, also after it was deleted", (t) => {
  const skipped = { ...ENDED, status: "skipped", reason: "the last run still works", started: "2026-01-03T08:00:00.000Z", ended: "2026-01-03T08:00:00.000Z", terminal: null, session: null };
  const { writeTask, agentSchedule } = setUp(t, { history: [ENDED, skipped] });
  assert.equal(agentSchedule("list", "example").out, `2026-01-03 08:00  skipped   scheduled  0s              the last run still works
2026-01-02 08:00  finished  scheduled  2m 26s  t1  s1`);
  writeTask("new");
  assert.equal(agentSchedule("list", "new").out, "new: no runs yet");
  assert.match(agentSchedule("list", "missing").err, /missing.md does not exist$/);
  assert.match(agentSchedule("list", "../x").err, /a task name is/);
});

test("lists every task as JSON, with what it does", (t) => {
  const { home, writeTask, fakeHc, removeNodeOf, agentSchedule } = setUp(t, { status: ENDED, history: [{ ...ENDED, session: "s0" }, ENDED] });
  fakeHc({});
  const read = () => JSON.parse(agentSchedule("list", "--json").out);
  writeTask("daily", { schedule: "daily 08:00", fields: "enabled: true\ncheck: test -e x\ndeny: [Write]\nmax_late: 3h", prompt: "/example" });
  writeTask("wrong", { schedule: "daily 08:00", fields: "enabled: true\ndenny: [Write]" });
  const before = read();
  assert.deepEqual(before.map(({ name, synced, next }) => [name, synced, next]), [["daily", false, null], ["example", false, null], ["wrong", false, null]]);
  assert.deepEqual([before[2].errors, before[2].details], [["denny: unknown field"], null]);

  agentSchedule("sync");
  const [daily, example] = read();
  const { next, hash, text, ...rest } = daily;
  assert.match(hash, /^\w{64}$/);
  assert.equal(text, readFileSync(join(home, ".config/agent-schedule/tasks/daily.md"), "utf8"));
  assert.deepEqual(rest, { name: "daily", folder: join(home, "code"), enabled: true, synced: true, jobError: null, errors: [], runs: [], details: {
    schedule: { type: "days", days: [0, 1, 2, 3, 4, 5, 6], hour: 8, minute: 0 },
    permissions: null, model: null, deny: ["Write"], check: "test -e x", maxLate: 180, prompt: "/example",
  } });
  assert.match(next, /T08:00:00.000Z$/);
  assert.ok(new Date(next) > new Date());
  assert.equal(example.next, null);
  assert.deepEqual(example.runs.map((run) => run.session), ["s1", "s0"]);

  removeNodeOf("daily");
  assert.deepEqual([read()[0].jobError, read()[0].next], ["node was moved or removed. Run agent-schedule sync", null]);
  assert.match(agentSchedule("list").out, /daily +enabled +no runs yet +node was moved or removed/);
  agentSchedule("sync");
  assert.equal(read()[0].jobError, null);

  writeTask("daily", { schedule: "daily 09:00", fields: "enabled: true" });
  assert.deepEqual([read()[0].synced, read()[0].next], [false, null]);
});

test("the first run in the JSON is the current one, or failed when its runner died", (t) => {
  for (const [pid, status] of [[startRunner(t, "example"), "running"], [RUNNING.pid, "failed"]]) {
    const { agentSchedule } = setUp(t, { status: { ...RUNNING, pid }, history: [ENDED] });
    const [{ runs }] = JSON.parse(agentSchedule("list", "--json").out);
    assert.deepEqual(runs.map((run) => run.status), [status, "finished"]);
  }
});

test("the JSON is an empty list without tasks", (t) => {
  assert.equal(fakeHome(t).agentSchedule("list", "--json").out, "[]");
});

test("the JSON has the real path of a folder behind a symlink, and none of a missing one", (t) => {
  const { home, agentSchedule } = setUp(t);
  const folder = () => JSON.parse(agentSchedule("list", "--json").out)[0].folder;
  renameSync(join(home, "code"), join(home, "real"));
  assert.equal(folder(), null);
  symlinkSync(join(home, "real"), join(home, "code"));
  assert.equal(folder(), join(home, "real"));
});
