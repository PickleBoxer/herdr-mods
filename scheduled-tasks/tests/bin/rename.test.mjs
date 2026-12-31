import assert from "node:assert/strict";
import { existsSync, lstatSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

const RUN = { status: "finished", reason: null, started: "2026-01-02T08:00:00.000Z", ended: "2026-01-02T08:01:00.000Z", pid: null };

// A home with the synced tasks "example", which has a past run, and "other".
function setUp(t) {
  const home = fakeHome(t);
  home.fakeHc({ ls: [{ terminals: [{ address: "t7" }] }] });
  home.writeTask("example", { schedule: "mon 08:00", fields: "enabled: true" });
  home.writeTask("other");
  home.agentSchedule("sync");
  writeFileSync(join(home.state, "example.json"), JSON.stringify(RUN));
  writeFileSync(join(home.state, "example.history.jsonl"), `${JSON.stringify(RUN)}\n`);
  const listed = (name) => JSON.parse(home.agentSchedule("list", "--json").out).find((task) => task.name === name);
  return { ...home, listed, text: (name) => readFileSync(join(home.tasks, `${name}.md`), "utf8") };
}

test("moves the task file, its job, its runs and its open terminal", (t) => {
  const { home, tasks, state, listed, text, loadedJobs, hcCalls, agentSchedule } = setUp(t);
  const before = listed("example"), content = text("example");
  assert.deepEqual(agentSchedule("rename", "example", "new-name"), { code: 0, out: "example: renamed to new-name", err: "" });
  assert.deepEqual(readdirSync(tasks).sort(), ["new-name.md", "other.md"]);
  assert.equal(text("new-name"), content);
  assert.deepEqual(listed("new-name"), { ...before, name: "new-name" });
  assert.deepEqual(Object.keys(loadedJobs()).sort(), ["dev.agent-schedule.new-name", "dev.agent-schedule.other"]);
  assert.ok(!existsSync(join(home, "Library/LaunchAgents/dev.agent-schedule.example.plist")));
  assert.deepEqual(readdirSync(state).sort(), ["new-name.history.jsonl", "new-name.json"]);
  // So that the next run closes the terminal of the last one.
  assert.deepEqual(hcCalls().at(-1), ["label", "t7", "agent-schedule=new-name", "--json"]);
});

test("does not approve a file that changed since the last sync", (t) => {
  const { writeTask, listed, loadedJobs, agentSchedule } = setUp(t);
  writeTask("example", { schedule: "mon 08:00", fields: "enabled: true", prompt: "/changed" });
  assert.equal(agentSchedule("rename", "example", "new-name").code, 0);
  assert.equal(listed("new-name").synced, false);
  assert.deepEqual(Object.keys(loadedJobs()), ["dev.agent-schedule.other"]);
});

test("changes nothing when the name is wrong or taken, or the task runs", (t) => {
  const { tasks, state, setJobs, loadedJobs, agentSchedule } = setUp(t);
  const files = () => [readdirSync(tasks), readdirSync(state), loadedJobs()], before = files();
  const refused = (from, to, reason) => {
    const { code, err } = agentSchedule("rename", from, to);
    assert.equal(code, 1);
    assert.match(err, reason);
  };
  refused("example", "other", /^other: a task with this name already exists$/);
  refused("example", "example", /already exists/);
  refused("example", "../example", /a task name is 1 to 32/);
  refused("missing", "new-name", /does not exist/);
  assert.deepEqual(files(), before);
  writeFileSync(join(state, "deleted.history.jsonl"), `${JSON.stringify(RUN)}\n`);
  refused("example", "deleted", /^deleted: a deleted task with this name still has past runs\. Choose another name$/);
  assert.ok(existsSync(join(tasks, "example.md")));
  setJobs({ "dev.agent-schedule.example": "42" });
  refused("example", "new-name", /^example: it is running/);
  assert.ok(existsSync(join(tasks, "example.md")));
});

test("renames without Herdr's core running, and keeps a symlink", (t) => {
  const { home, tasks, fakeHc, agentSchedule } = setUp(t);
  const real = join(home, "real.md");
  renameSync(join(tasks, "example.md"), real);
  symlinkSync(real, join(tasks, "example.md"));
  fakeHc({ ls: [{ error: "no core" }] });
  assert.equal(agentSchedule("rename", "example", "new-name").code, 0);
  assert.ok(lstatSync(join(tasks, "new-name.md")).isSymbolicLink());
  assert.ok(existsSync(real));
});
