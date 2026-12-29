import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { runCheck } from "../../mods/scheduled-tasks/bin/run-check.js";
import { fakeHome } from "./fake-home.mjs";

// A home with the enabled and synced task "example". Its last time was 2 hours ago, give or take a few seconds.
function setUp(t, fields) {
  const home = fakeHome(t);
  const time = new Date(Date.now() - 120 * 60_000), two = (n) => String(n).padStart(2, "0");
  home.fakeHc({ ls: [{ terminals: [] }], run: [{ address: "t1" }], wait: [{ ended: true, reason: "status", status: "done", turn: 1 }] });
  home.writeTask("example", { schedule: `daily ${two(time.getUTCHours())}:${two(time.getUTCMinutes())}`, fields: `enabled: true\n${fields}` });
  home.agentSchedule("sync");
  const plist = readFileSync(join(home.home, "Library/LaunchAgents/dev.agent-schedule.example.plist"), "utf8");
  return { ...home, runJob: () => home.scheduledRun("example", plist.match(/HASH<\/key>\n<string>(\w+)</)[1]) };
}

test("max_late skips a scheduled run that is too late", (t) => {
  const { hcCalls, notifications, runJob, agentSchedule } = setUp(t, "max_late: 1h");
  assert.match(runJob().out, /^example: skipped: it is 12[01] minutes late, and max_late is 60$/);
  assert.deepEqual([hcCalls(), notifications()], [[], []]);
  agentSchedule("start", "example");
  assert.match(runJob().out, /finished$/);
});

test("max_late allows a run within the limit", (t) => {
  assert.match(setUp(t, "max_late: 3h").runJob().out, /finished$/);
});

test("check runs in the task's folder, and skips the run when it fails, also by hand", (t) => {
  const { home, hcCalls, notifications, runJob, agentSchedule } = setUp(t, "check: echo first; pwd; exit 3");
  const skipped = `example: skipped: check failed with exit code 3: ${home}/code`;
  assert.deepEqual([runJob(), agentSchedule("run", "example")].map(({ code, out }) => [code, out]), [[0, skipped], [0, skipped]]);
  assert.deepEqual([hcCalls(), notifications()], [[], []]);
  assert.equal(agentSchedule("list", "example").out.split("\n").length, 2);
});

test("the task runs when check passes", (t) => {
  assert.match(setUp(t, "check: test -d .").runJob().out, /finished$/);
});

test("check runs in a login shell", (t) => {
  const { home, runJob } = setUp(t, 'check: test "$FROM_PROFILE" = yes');
  assert.match(runJob().out, /skipped: check failed/);
  for (const file of [".zprofile", ".profile"]) writeFileSync(join(home, file), "export FROM_PROFILE=yes\n");
  assert.match(runJob().out, /finished$/);
});

// Keeps the profile of the person who runs the tests out of them.
function useFakeHome(t) {
  const { home } = fakeHome(t), before = process.env.HOME;
  process.env.HOME = home;
  t.after(() => { process.env.HOME = before; });
  return home;
}

test("says why a check failed", async (t) => {
  useFakeHome(t);
  assert.equal(await runCheck("true", "/"), null);
  assert.equal(await runCheck("exit 1", "/"), "check failed with exit code 1");
  assert.equal(await runCheck("echo out; echo error >&2; exit 2", "/"), "check failed with exit code 2: error");
  assert.equal(await runCheck("kill $$", "/"), "check failed with SIGTERM");
});

test("the last line is the one written last, on stdout or stderr", async (t) => {
  useFakeHome(t);
  for (const [command, last] of [["echo error >&2; echo out; exit 2", "out"], ["echo out; echo error >&2; exit 2", "error"]]) {
    const result = runCheck(command, "/");
    // Blocks this process until the command has ended, so that all its output is there to read at once.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    assert.equal(await result, `check failed with exit code 2: ${last}`);
  }
});

test("stops a slow check, and what it started", async (t) => {
  const home = useFakeHome(t);
  assert.equal(await runCheck("(sleep 2; touch late) & wait", home, 1000), "check took over 1 seconds");
  await sleep(1500);
  assert.ok(!existsSync(join(home, "late")));
});
