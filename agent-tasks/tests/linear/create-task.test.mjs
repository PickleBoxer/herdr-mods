// node --test agent-tasks/tests/linear/create-task.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CREATE, issueTask, newTask } from "../../mods/agent-tasks/linear/create-task.js";
import { parseTodo } from "../../mods/agent-tasks/shared/task-files.js";

const linear = { id: "ENG-1", uuid: "u-1", previous: ["OLD-9"], title: "Export  orders\n as CSV", url: "https://linear.app/acme/issue/ENG-1/export", branch: "ana/eng-1-export-orders-as-csv" };

test("a new task has the issue's fields, in a folder named after the branch", () => {
  const { slug, text } = newTask(linear), todo = parseTodo(text);
  assert.equal(slug, "eng-1-export-orders-as-csv");
  assert.deepEqual([todo.title, todo.status, todo.source, todo.branch, todo.steps, todo.notes],
    ["Export orders as CSV", "open", `ENG-1 (${linear.url})`, linear.branch, [], []]);
  assert.equal(newTask({ ...linear, branch: "ENG-1/../Größe & co" }).slug, "gr-e-co");
  assert.equal(newTask({ ...linear, branch: "ana/输出" }).slug, "eng-1", "without a usable name, the key");
});

test("creates a task's folder once, out of git", (t) => {
  const base = mkdtempSync(join(tmpdir(), "new task "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const create = (text, cwd = base) => spawnSync("sh", ["-c", CREATE, "sh", "eng-1-export", text], { cwd, encoding: "utf8" }).status;
  assert.equal(create("x"), 3, "not in a git repo");
  execFileSync("git", ["init", "-q"], { cwd: base });
  mkdirSync(join(base, "src"));
  assert.equal(create("# It's \"$HOME\" %s\n", join(base, "src")), 0);
  const file = join(base, ".agents/tasks/eng-1-export/todo.md");
  assert.equal(readFileSync(file, "utf8"), "# It's \"$HOME\" %s\n");
  assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: base, encoding: "utf8" }), "");
  assert.equal(create("other"), 4, "never overwrites a folder");
  assert.equal(readFileSync(file, "utf8"), "# It's \"$HOME\" %s\n");
});

test("an issue's task: only by its source", () => {
  const task = (slug, source = null) => ({ slug, source, branch: "ana/eng-1-x" });
  const named = task("export", `ENG-1 (${linear.url})`), old = task("old", "OLD-9"), other = task("eng-1-x");
  assert.equal(issueTask(linear, [other, named]), named);
  assert.equal(issueTask(linear, [other, old]), old, "by a key from before it moved");
  assert.equal(issueTask(linear, [other]), null);
});
