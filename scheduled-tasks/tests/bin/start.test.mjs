import assert from "node:assert/strict";
import { existsSync, lstatSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

const LABEL = "dev.agent-schedule.example";
const WEEKLY = "mon 08:00";

// A home with the task "example", paused and synced.
function setUp(t, options = { schedule: WEEKLY }) {
  const home = fakeHome(t);
  home.fakeHc({ ls: [{ terminals: [] }], run: [{ address: "t1" }], wait: [{ ended: true, reason: "status", status: "done", turn: 1 }] });
  home.writeTask("example", options);
  home.agentSchedule("sync");
  const plist = () => readFileSync(join(home.home, `Library/LaunchAgents/${LABEL}.plist`), "utf8");
  const marker = join(home.state, "example.start");
  const lastRun = () => {
    const { status, reason, byHand } = JSON.parse(readFileSync(join(home.state, "example.json"), "utf8"));
    return { status, reason, byHand };
  };
  // What launchd does when it starts the job.
  const runJob = () => home.scheduledRun("example", plist().match(/HASH<\/key>\n<string>(\w+)</)[1]);
  return { ...home, plist, marker, lastRun, runJob };
}

test("start runs a paused task as started by hand", (t) => {
  const { marker, startedJobs, lastRun, runJob, agentSchedule } = setUp(t);
  assert.deepEqual(agentSchedule("start", "example"), { code: 0, out: "example: started", err: "" });
  assert.deepEqual(startedJobs(), [LABEL]);
  runJob();
  assert.deepEqual(lastRun(), { status: "finished", reason: null, byHand: true });
  assert.ok(!existsSync(marker));
});

test("a scheduled run skips a paused task, also with an old marker", (t) => {
  const { marker, hcCalls, lastRun, runJob } = setUp(t);
  const paused = { status: "skipped", reason: "the task is paused", byHand: false };
  runJob();
  assert.deepEqual(lastRun(), paused);
  writeFileSync(marker, new Date(Date.now() - 61_000).toISOString());
  runJob();
  assert.deepEqual(lastRun(), paused);
  assert.ok(!existsSync(marker));
  assert.deepEqual(hcCalls(), []);
});

test("start refuses a running, changed, broken or unsynced task or a missing node, and leaves no marker", (t) => {
  const { marker, removeNodeOf, startedJobs, setJobs, writeTask, agentSchedule } = setUp(t);
  const refused = (name, reason) => {
    const { code, err } = agentSchedule("start", name);
    assert.equal(code, 1);
    assert.match(err, reason);
    assert.ok(!existsSync(marker));
  };
  setJobs({ [LABEL]: "42" });
  refused("example", /already running/);
  setJobs({ [LABEL]: "-" });
  removeNodeOf("example");
  refused("example", /node was moved or removed/);
  writeTask("example", { prompt: "/other" });
  refused("example", /new or changed\. Run agent-schedule sync first/);
  writeTask("example", { fields: "denny: [Write]" });
  refused("example", /denny: unknown field/);
  writeTask("new");
  refused("new", /new or changed/);
  refused("missing", /does not exist/);
  assert.deepEqual(startedJobs(), []);
});

test("enable and disable change the file and the job's times, but not other jobs", (t) => {
  const { tasks, writeTask, loadedJobs, plist, lastRun, runJob, agentSchedule } = setUp(t);
  const text = () => readFileSync(join(tasks, "example.md"), "utf8");
  writeTask("new");
  assert.equal(agentSchedule("enable", "example").out, "example: enabled, job updated");
  assert.match(text(), /^enabled: true$/m);
  assert.match(plist(), /StartCalendarInterval/);
  runJob();
  assert.deepEqual(lastRun(), { status: "finished", reason: null, byHand: false });
  assert.equal(agentSchedule("disable", "example").out, "example: paused, job updated");
  assert.match(text(), /^enabled: false$/m);
  assert.doesNotMatch(plist(), /StartCalendarInterval/);
  assert.deepEqual(Object.keys(loadedJobs()), [LABEL]);
});

test("a broken task can be paused, but not enabled", (t) => {
  const { tasks, writeTask, agentSchedule } = setUp(t);
  const text = () => readFileSync(join(tasks, "example.md"), "utf8");
  writeTask("example", { fields: "enabled: false\ndenny: [Write]" });
  assert.match(agentSchedule("enable", "example").err, /denny: unknown field/);
  assert.match(text(), /enabled: false/);
  writeTask("example", { fields: "enabled: true\ndenny: [Write]" });
  assert.match(agentSchedule("disable", "example").err, /denny: unknown field/);
  assert.match(text(), /enabled: false/);
});

test("a task file that is a symlink stays one", (t) => {
  const { home, tasks, agentSchedule } = setUp(t);
  const file = join(tasks, "example.md"), real = join(home, "real.md");
  renameSync(file, real);
  symlinkSync(real, file);
  agentSchedule("enable", "example");
  assert.ok(lstatSync(file).isSymbolicLink());
  assert.match(readFileSync(real, "utf8"), /enabled: true/);
});

test("enable with a hash refuses a file that changed since", (t) => {
  const { tasks, writeTask, agentSchedule } = setUp(t);
  const read = () => JSON.parse(agentSchedule("list", "--json").out).find(({ name }) => name === "example");
  const seen = read().hash;
  writeTask("example", { prompt: "/other", fields: "enabled: false" });
  const { code, err } = agentSchedule("enable", "example", seen);
  assert.deepEqual([code, err], [1, "example: the task file just changed. Look at it again first"]);
  assert.match(readFileSync(join(tasks, "example.md"), "utf8"), /enabled: false/);
  assert.equal(agentSchedule("enable", "example", read().hash).code, 0);
  assert.equal(read().enabled, true);
});
