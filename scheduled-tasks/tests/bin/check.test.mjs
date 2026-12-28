import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const SCRIPT = resolve(import.meta.dirname, "../../mods/scheduled-tasks/bin/agent-schedule");

// A home folder where Claude trusts ~/trusted.
function setUp(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "agent-schedule-")));
  t.after(() => rmSync(home, { recursive: true }));
  for (const dir of ["trusted/inside", "other"]) mkdirSync(join(home, dir), { recursive: true });
  const projects = { [join(home, "trusted")]: { hasTrustDialogAccepted: true }, [join(home, "other")]: { hasTrustDialogAccepted: false } };
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ projects }));
  const tasks = join(home, ".config/agent-schedule/tasks");
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, HOME: home }, encoding: "utf8" });
    return { status, out: stdout.trim(), err: stderr.trim() };
  };
  const checkFolder = (folder) => {
    mkdirSync(tasks, { recursive: true });
    writeFileSync(join(tasks, "example.md"), `---\nfolder: ${folder}\nschedule: manual\n---\n/example\n`);
    return run("check", "example");
  };
  return { home, tasks, run, checkFolder };
}

test("creates the task folder, and says which file is missing", (t) => {
  const { tasks, run } = setUp(t);
  assert.deepEqual(run("check", "example"), { status: 1, out: "", err: `example: ${tasks}/example.md does not exist` });
  assert.ok(existsSync(tasks));
});

test("accepts a task in a trusted folder, or in a folder inside it", (t) => {
  const { home, checkFolder } = setUp(t);
  for (const folder of ["~/trusted", "~/trusted/inside", join(home, "trusted")]) {
    assert.deepEqual(checkFolder(folder), { status: 0, out: "example: ok", err: "" });
  }
});

test("refuses a folder that is missing or that Claude does not trust", (t) => {
  const { home, checkFolder } = setUp(t);
  assert.deepEqual(checkFolder("~/missing"), { status: 1, out: "", err: `example: folder: ${home}/missing is not a folder` });
  assert.match(checkFolder("~/other").err, /^example: folder: Claude does not trust .*\/other yet/);
  rmSync(join(home, ".claude.json"));
  assert.match(checkFolder("~/trusted").err, /does not trust/);
});

test("prints every error of a file", (t) => {
  const { tasks, run } = setUp(t);
  run("check", "example");
  writeFileSync(join(tasks, "example.md"), "---\nfolder: ~/trusted\nschedule: never\ndenny: [Write]\n---\n/example\n");
  const { status, err } = run("check", "example");
  assert.equal(status, 1);
  assert.match(err, /^example: schedule: must be .*\nexample: denny: unknown field$/);
});

test("refuses a wrong name or command", (t) => {
  const { run } = setUp(t);
  assert.match(run("check", "../example").err, /a task name is/);
  for (const args of [[], ["check"], ["check", "a", "b"], ["constructor", "a"]]) {
    const { status, err } = run(...args);
    assert.equal(status, 2);
    assert.match(err, /^usage:/);
  }
});
