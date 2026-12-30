import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTask } from "../../mods/scheduled-tasks/shared/task-file.js";
import { fakeHome } from "../bin/fake-home.mjs";

// The manual, as an agent gets it.
function manual(t) {
  const { code, out } = fakeHome(t).agentSchedule("--skill");
  assert.equal(code, 0);
  return out;
}

test("the example is a valid, paused task that uses every field", (t) => {
  const [, example] = manual(t).match(/```markdown\n([\s\S]*?)```/);
  const { task, errors } = parseTask(example);
  assert.deepEqual(errors, []);
  assert.equal(task.enabled, false);
  assert.deepEqual(Object.keys(task).filter((field) => task[field] === null), []);
});

test("the schedules it names are valid", (t) => {
  const [, row] = manual(t).match(/^\| `schedule` \| (.*) \|$/m);
  const schedules = [...new Set([...row.matchAll(/`([^`]+)`/g)].map(([, value]) => value))];
  assert.equal(schedules.length, 6);
  for (const schedule of schedules) {
    assert.deepEqual(parseTask(`---\nfolder: /example\nschedule: ${schedule}\n---\n/example\n`).errors, [], schedule);
  }
});
