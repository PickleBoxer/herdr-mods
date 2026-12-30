// A task that runs once.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

// The time is a few minutes ago, in this year or some years from it. The script runs in UTC.
function setUp(t, { years = 0, enabled = true } = {}) {
  const home = fakeHome(t), time = new Date(Date.now() - 5 * 60_000).toISOString();
  home.fakeHc({ ls: [{ terminals: [] }], run: [{ address: "t1" }], wait: [{ ended: true, reason: "status", status: "done", turn: 1 }] });
  // The first of the month, because 29 February is not in every year. For this year, the day has to be right.
  const date = years ? `${Number(time.slice(0, 4)) + years}-${time.slice(5, 7)}-01` : time.slice(0, 10);
  home.writeTask("example", { schedule: `once ${date} ${time.slice(11, 16)}`, fields: `enabled: ${enabled}` });
  home.agentSchedule("sync");
  const plist = readFileSync(join(home.home, "Library/LaunchAgents/dev.agent-schedule.example.plist"), "utf8");
  const listed = () => JSON.parse(home.agentSchedule("list", "--json").out)[0];
  return { ...home, listed, runJob: () => home.scheduledRun("example", plist.match(/HASH<\/key>\n<string>(\w+)</)[1]) };
}

test("runs at its time, and has no next one", (t) => {
  const { runJob, listed } = setUp(t);
  assert.match(runJob().out, /finished$/);
  const { next, runs } = listed();
  assert.deepEqual([next, runs.length], [null, 1]);
});

test("doesn't run in another year, and keeps its last run, but still runs by hand", (t) => {
  for (const years of [-2, 2]) {
    const { runJob, listed, hcCalls, agentSchedule } = setUp(t, { years });
    assert.match(runJob().out, /^example: skipped: it runs only in \d{4}$/);
    assert.deepEqual([hcCalls(), listed().runs], [[], []]);
    agentSchedule("start", "example");
    assert.match(runJob().out, /finished$/);
  }
});

test("can't be enabled after its time", (t) => {
  const past = setUp(t, { enabled: false });
  assert.deepEqual(past.agentSchedule("enable", "example"), { code: 1, out: "", err: "example: its only time has passed. Set a new one first" });
  assert.equal(past.listed().enabled, false);
  assert.equal(setUp(t, { enabled: false, years: 2 }).agentSchedule("enable", "example").code, 0);
});
