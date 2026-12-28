import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { setImmediate } from "node:timers";

// Node can't load Herdr's modules, so this one has only what the class and its imports take.
const NAMES = ["agents", "appHome", "checking", "exec", "focused", "hc", "knownAgents", "layout", "notify", "openOverlay", "panes", "props",
  "run", "setShared", "shared", "spaces", "terminals", "window"];
const herdr = { checking: () => false, window: () => ({ visible: true }), props: () => ({ overlay: 1 }) };
globalThis.fakeHerdr = herdr;
const source = NAMES.map((name) => `export const ${name} = (...args) => globalThis.fakeHerdr.${name}(...args);`).join("\n");
registerHooks({ resolve: (name, context, next) => name === "herdr"
  ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true } : next(name, context) });
const { FolderTasks } = await import("../../mods/agent-tasks/shared/folder-tasks.js");

const output = (...slugs) => `\x1eC/shop\n\x1eW/shop\n\x1eBmain\n${slugs.map((x) => `\x1eT/shop/.agents/tasks/${x}/\n# ${x}\n\x1eM100\n`).join("")}`;

// Each read waits until answer() gives its result.
function start(at) {
  const reads = [], seen = { notified: 0, changed: 0 }, where = { ...at };
  herdr.exec = (_program, _args, { cwd }) => new Promise((resolve, reject) => reads.push({ cwd, resolve, reject }));
  const cx = { spawn: (f) => { f(cx); }, notify: () => seen.notified++ };
  const tasks = new FolderTasks("tasks", 5000, () => where, () => seen.changed++);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  return { tasks, cx, where, seen, reads, answer: async (r) => { reads.shift().resolve({ code: 0, stderr: "", ...r }); await settle(); },
    fail: async (e) => { reads.shift().reject(e); await settle(); } };
}
const titles = (tasks) => tasks.list()?.map((x) => x.title) ?? null;

test("reads the folder's tasks, and tells only when they changed", async () => {
  const { tasks, cx, seen, answer } = start({ cwd: "/shop", on: null });
  assert.deepEqual([titles(tasks), tasks.isRead(), tasks.message()], [null, false, "Loading tasks…"]);
  tasks.follow(cx);
  await answer({ stdout: output("export") });
  assert.deepEqual([titles(tasks), tasks.isRead(), seen], [["export"], true, { notified: 1, changed: 1 }]);
  tasks.read(cx);
  await answer({ stdout: output("export") });
  assert.deepEqual(seen, { notified: 1, changed: 1 });
  tasks.read(cx);
  await answer({ stdout: output() });
  assert.deepEqual([titles(tasks), tasks.message()], [[], "No tasks in this repo"]);
});

test("says why there are no tasks, and gets over it", async () => {
  const { tasks, cx, where, answer, fail } = start({ cwd: "/shop", on: null });
  tasks.read(cx);
  await answer({ code: 3 });
  assert.deepEqual([titles(tasks), tasks.isRead(), tasks.message()], [null, true, "Not in a git repo"]);
  tasks.read(cx);
  await answer({ code: 1, stderr: "no access\n" });
  assert.equal(tasks.message(), "Cannot read tasks: no access");
  tasks.read(cx);
  await fail(new Error("timed out"));
  assert.equal(tasks.message(), "Cannot read tasks: Error: timed out");
  tasks.read(cx);
  await answer({ stdout: output("export") });
  assert.deepEqual(titles(tasks), ["export"]);
  where.cwd = null;
  assert.deepEqual([titles(tasks), tasks.isRead(), tasks.message()], [null, true, "Not in a git repo"]);
});

test("a late answer for the last folder doesn't show in the next one", async () => {
  const { tasks, cx, where, reads, answer } = start({ cwd: "/shop", on: null });
  tasks.read(cx);
  where.cwd = "/blog";
  tasks.follow(cx);
  assert.deepEqual(reads.map((x) => x.cwd), ["/shop", "/blog"]);
  await answer({ stdout: output("export") });
  assert.deepEqual([titles(tasks), tasks.isRead()], [null, false]);
  await answer({ stdout: output("post") });
  assert.deepEqual(titles(tasks), ["post"]);
});

test("a dropped task stays away when the next read is as old", async () => {
  const { tasks, cx, answer } = start({ cwd: "/shop", on: null });
  tasks.read(cx);
  await answer({ stdout: output("export", "import") });
  tasks.read(cx);
  tasks.drop("/shop/.agents/tasks/export");
  await answer({ stdout: output("export", "import") });
  assert.deepEqual(titles(tasks), ["import"]);
});
