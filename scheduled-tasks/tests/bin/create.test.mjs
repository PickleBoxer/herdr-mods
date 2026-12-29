import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { NEW_TASK, writeFields } from "../../mods/scheduled-tasks/shared/task-file.js";
import { fakeHome } from "./fake-home.mjs";

const FIELDS = { folder: "~/code", schedule: "daily 08:00", deny: "Write", prompt: "/example" };
const TEXT = "---\nfolder: ~/code\nschedule: daily 08:00\nenabled: false\ndeny: [Write]\n---\n/example\n";

function setUp(t) {
  const home = fakeHome(t);
  home.fakeHc({});
  const file = (name) => join(home.tasks, `${name}.md`);
  return { ...home, file, text: (name) => readFileSync(file(name), "utf8") };
}

test("creates a paused task and syncs only that one", (t) => {
  const { writeTask, agentSchedule, loadedJobs, text } = setUp(t);
  writeTask("other");
  assert.deepEqual(agentSchedule("create", "example", writeFields(NEW_TASK, FIELDS)),
    { code: 0, out: "example: created, job added", err: "" });
  assert.equal(text("example"), TEXT);
  assert.deepEqual(Object.keys(loadedJobs()), ["dev.agent-schedule.example"]);
  const [task] = JSON.parse(agentSchedule("list", "--json").out);
  assert.deepEqual([task.name, task.enabled, task.synced, task.next], ["example", false, true, null]);
});

test("a new task is paused, also when its text says otherwise", (t) => {
  const { agentSchedule, text } = setUp(t);
  assert.equal(agentSchedule("create", "example", TEXT.replace("false", "true")).code, 0);
  assert.equal(text("example"), TEXT);
});

test("creates nothing when the name is taken or something is wrong", (t) => {
  const { writeTask, agentSchedule, file, text } = setUp(t);
  writeTask("taken");
  const before = text("taken");
  assert.deepEqual(agentSchedule("create", "taken", TEXT), { code: 1, out: "", err: "taken: a task with this name already exists" });
  assert.equal(text("taken"), before);
  for (const name of ["", "Example", "../example"]) assert.match(agentSchedule("create", name, TEXT).err, /a task name is 1 to 32/);
  assert.equal(agentSchedule("create", "example", NEW_TASK).err,
    "example: folder: has no value\nexample: schedule: has no value\nexample: the prompt is missing");
  assert.ok(!existsSync(file("example")));
});
