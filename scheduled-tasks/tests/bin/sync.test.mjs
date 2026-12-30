import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

const LABEL = "dev.agent-schedule.example";

function setUp(t) {
  const home = fakeHome(t);
  const jobs = join(home.home, "Library/LaunchAgents");
  home.fakeHc({ ls: [{ terminals: [] }], run: [{ address: "t1" }], wait: [{ ended: true, reason: "status", status: "done", turn: 1 }] });
  mkdirSync(jobs, { recursive: true });
  const plist = (name = "example") => readFileSync(join(jobs, `dev.agent-schedule.${name}.plist`), "utf8");
  return { ...home, jobs, plist, hash: () => plist().match(/AGENT_SCHEDULE_HASH<\/key>\n<string>(\w+)</)[1] };
}

const times = (plist) => [...(plist.split("StartCalendarInterval")[1] ?? "").matchAll(/<dict>(.*?)<\/dict>/gs)]
  .map(([, dict]) => Object.fromEntries([...dict.matchAll(/<key>(\w+)<\/key>\s*<integer>(\d+)/g)].map(([, key, value]) => [key, Number(value)])));

test("adds a job that runs the task with full paths", (t) => {
  const { home, writeTask, plist, loadedJobs, agentSchedule } = setUp(t);
  writeTask("example");
  assert.deepEqual(agentSchedule("sync"), { code: 0, out: "example  added", err: "" });
  assert.deepEqual(loadedJobs(), { [LABEL]: "-" });
  const args = plist().match(/ProgramArguments<\/key>\n<array>(.*?)<\/array>/s)[1].match(/(?<=<string>).*(?=<)/g);
  // With Homebrew, it is a link to this node.
  assert.equal(realpathSync(args[0]), process.execPath);
  assert.doesNotMatch(args[0], /\/Cellar\//);
  assert.ok(args.slice(1).join(" ").endsWith("/bin/agent-schedule run example"));
  assert.ok(plist().includes(`<string>${home}/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>`));
});

test("gives the job the times of an enabled task, and none to a paused or manual one", (t) => {
  const { writeTask, plist, agentSchedule } = setUp(t);
  const timesOf = (schedule, enabled = true) => {
    writeTask("example", { schedule, fields: `enabled: ${enabled}` });
    agentSchedule("sync");
    return times(plist());
  };
  assert.deepEqual(timesOf("sun,thu 08:05"), [{ Weekday: 0, Hour: 8, Minute: 5 }, { Weekday: 4, Hour: 8, Minute: 5 }]);
  assert.equal(timesOf("daily 08:05").length, 7);
  assert.deepEqual(timesOf("hourly :07"), [{ Minute: 7 }]);
  assert.deepEqual(timesOf("once 2099-01-05 08:05"), [{ Month: 1, Day: 5, Hour: 8, Minute: 5 }]);
  assert.deepEqual(timesOf("manual"), []);
  assert.deepEqual(timesOf("daily 08:05", false), []);
});

test("changes only what is needed, and leaves running and other jobs alone", (t) => {
  const { jobs, writeTask, tasks, setJobs, loadedJobs, plist, agentSchedule } = setUp(t);
  writeFileSync(join(jobs, "com.example.other.plist"), "");
  setJobs({ "com.example.other": "-" });
  for (const name of ["changed", "gone", "running", "running-gone", "same"]) writeTask(name);
  agentSchedule("sync");
  setJobs({ ...loadedJobs(), "dev.agent-schedule.running": "42", "dev.agent-schedule.running-gone": "43" });
  const before = plist("running");
  for (const name of ["changed", "running"]) writeTask(name, { prompt: "/other" });
  for (const name of ["gone", "running-gone"]) rmSync(join(tasks, `${name}.md`));
  assert.equal(agentSchedule("sync").out, `changed       updated
running       not updated, because it is running. Run sync again later
same          unchanged
gone          removed
running-gone  not removed, because it is running. Try again later`);
  assert.equal(plist("running"), before);
  assert.deepEqual(Object.keys(loadedJobs()).sort(), ["com.example.other", ...["changed", "running", "running-gone", "same"].map((n) => `dev.agent-schedule.${n}`)]);
  assert.ok(existsSync(join(jobs, "com.example.other.plist")));
});

test("loads a job again that launchd lost", (t) => {
  const { writeTask, setJobs, loadedJobs, agentSchedule } = setUp(t);
  writeTask("example");
  agentSchedule("sync");
  setJobs({});
  assert.equal(agentSchedule("sync").out, "example  updated");
  assert.deepEqual(loadedJobs(), { [LABEL]: "-" });
});

test("reports a broken task, keeps its job and still syncs the others", (t) => {
  const { writeTask, loadedJobs, agentSchedule } = setUp(t);
  writeTask("example");
  agentSchedule("sync");
  writeTask("example", { fields: "denny: [Write]" });
  writeTask("new");
  assert.deepEqual(agentSchedule("sync"), { code: 1, out: "new  added", err: "example: denny: unknown field" });
  assert.deepEqual(Object.keys(loadedJobs()), [LABEL, "dev.agent-schedule.new"]);
});

test("a scheduled run of a changed file is skipped until the next sync", (t) => {
  const { writeTask, hash, hcCalls, agentSchedule, scheduledRun } = setUp(t);
  writeTask("example");
  agentSchedule("sync");
  const old = hash();
  // Broken too, because the hash comes first.
  writeTask("example", { fields: "denny: [Write]" });
  assert.equal(scheduledRun("example", old).out, "example: skipped: the task file changed. Run agent-schedule sync");
  assert.deepEqual(hcCalls(), []);
  assert.match(agentSchedule("list", "example").out, /skipped .*the task file changed/);
  writeTask("example", { prompt: "/other", fields: "enabled: true" });
  agentSchedule("sync");
  assert.match(scheduledRun("example", hash()).out, /example: finished$/);
});

test("uninstall removes every job of ours, and keeps the tasks and other jobs", (t) => {
  const { jobs, tasks, writeTask, setJobs, loadedJobs, agentSchedule } = setUp(t);
  assert.equal(agentSchedule("uninstall").out, "no launchd jobs");
  setJobs({ "com.example.other": "-" });
  writeTask("example");
  writeTask("other");
  agentSchedule("sync");
  assert.equal(agentSchedule("uninstall").out, "example  removed\nother    removed");
  assert.deepEqual(loadedJobs(), { "com.example.other": "-" });
  assert.deepEqual(readdirSync(jobs), []);
  assert.deepEqual(readdirSync(tasks).sort(), ["example.md", "other.md"]);
});
