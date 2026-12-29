import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

const LABEL = "dev.agent-schedule.example", OTHER = "dev.agent-schedule.other";

// A home with the synced tasks "example" and "other".
function setUp(t) {
  const home = fakeHome(t);
  home.fakeHc({});
  home.writeTask("example");
  home.writeTask("other");
  home.agentSchedule("sync");
  return { ...home, jobFiles: () => readdirSync(join(home.home, "Library/LaunchAgents")).sort() };
}

test("deletes only this task's file and job, and keeps its past runs", (t) => {
  const { tasks, state, jobFiles, loadedJobs, agentSchedule } = setUp(t);
  const history = join(state, "example.history.jsonl"), run = '{"status":"finished","started":"2026-01-02T08:00:00.000Z"}\n';
  writeFileSync(history, run);
  assert.deepEqual(agentSchedule("delete", "example"), { code: 0, out: "example: deleted", err: "" });
  assert.deepEqual(readdirSync(tasks), ["other.md"]);
  assert.deepEqual(jobFiles(), [`${OTHER}.plist`]);
  assert.deepEqual(loadedJobs(), { [OTHER]: "-" });
  assert.equal(readFileSync(history, "utf8"), run);
});

test("deletes a broken task, and one without a job", (t) => {
  const { tasks, writeTask, agentSchedule } = setUp(t);
  writeTask("example", { fields: "denny: [Write]" });
  writeTask("new");
  for (const name of ["example", "new"]) assert.equal(agentSchedule("delete", name).code, 0);
  assert.deepEqual(readdirSync(tasks), ["other.md"]);
});

test("refuses a running task, and one that does not exist", (t) => {
  const { tasks, jobFiles, setJobs, agentSchedule } = setUp(t);
  setJobs({ [LABEL]: "42", [OTHER]: "-" });
  assert.deepEqual(agentSchedule("delete", "example"), { code: 1, out: "", err: "example: it is running. Try again later" });
  assert.ok(existsSync(join(tasks, "example.md")));
  assert.equal(jobFiles().length, 2);
  assert.match(agentSchedule("delete", "missing").err, /does not exist/);
  assert.match(agentSchedule("delete", "../example").err, /a task name is/);
});
