import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { lstatSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

// A home with the synced tasks "example" and "other". Listed is what the panel knows about "example".
function setUp(t) {
  const home = fakeHome(t);
  home.fakeHc({});
  home.writeTask("example", { schedule: "mon 08:00", fields: "enabled: true" });
  home.writeTask("other");
  home.agentSchedule("sync");
  const file = join(home.tasks, "example.md"), tasks = () => JSON.parse(home.agentSchedule("list", "--json").out);
  return { ...home, file, tasks, listed: () => tasks().find(({ name }) => name === "example"), text: () => readFileSync(file, "utf8") };
}

test("saves a task and syncs only that one", (t) => {
  const { listed, tasks, text, writeTask, agentSchedule } = setUp(t);
  writeTask("other", { prompt: "/changed" });
  const before = listed(), next = before.text.replace("mon 08:00", "tue 09:00");
  assert.equal(before.text, text());
  assert.deepEqual(agentSchedule("save", "example", before.hash, next), { code: 0, out: "example: saved, job updated", err: "" });
  assert.equal(text(), next);
  assert.equal(listed().next.slice(10), "T09:00:00.000Z");
  assert.deepEqual(tasks().map(({ name, synced }) => [name, synced]), [["example", true], ["other", false]]);
});

test("writes nothing when the text is wrong, the file changed or the task runs", (t) => {
  const { home, state, listed, text, agentSchedule } = setUp(t);
  const { hash, text: before } = listed();
  const refused = (seen, next, reason) => {
    const { code, err } = agentSchedule("save", "example", seen, next);
    assert.equal(code, 1);
    assert.match(err, reason);
    assert.equal(text(), before);
  };
  refused(hash, before.replace("mon", "monday"), /^example: schedule: must be/);
  refused(hash, before.replace("~/code", `${home}/missing`), /missing is not a folder/);
  refused("old", before, /changed since you opened it/);
  assert.match(agentSchedule("save", "missing", hash, before).err, /does not exist/);
  // A process that looks like the task's runner.
  const runner = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)", "agent-schedule", "run", "example"]);
  t.after(() => runner.kill());
  writeFileSync(join(state, "example.json"), JSON.stringify({ status: "running", pid: runner.pid }));
  refused(hash, before.replace("/example", "/new"), /it is running/);
});

test("keeps a symlink", (t) => {
  const { home, file, listed, agentSchedule } = setUp(t);
  renameSync(file, join(home, "real.md"));
  symlinkSync(join(home, "real.md"), file);
  const { hash, text } = listed();
  assert.equal(agentSchedule("save", "example", hash, text.replace("/example", "/new")).code, 0);
  assert.ok(lstatSync(file).isSymbolicLink());
  assert.match(readFileSync(join(home, "real.md"), "utf8"), /\/new/);
});
