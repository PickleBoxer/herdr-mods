import assert from "node:assert/strict";
import { test } from "node:test";
import { agentsOn, idleOn, startTab } from "../../mods/agent-tasks/shared/task-agents.js";

const SINCE = 1_700_000_000_000, MINUTE = 60_000;
const inMain = (slug, status, more) => ({ dir: `/r/.agents/tasks/${slug}`, status, branch: "main", ownBranch: false, updated: SINCE - 5 * MINUTE, ...more });
const agent = (address, more) => ({ address, status: "working", since: SINCE, cwd: "/r/src", task: null, pull: null, ...more });
const CHECKOUTS = [{ path: "/r", branch: "main" }, { path: "/r/trees/a", branch: "ana/a" }, { path: "/r/trees/none", branch: null }];
const marks = (tasks, ...agents) => Object.fromEntries([...agentsOn(tasks, CHECKOUTS, agents)].map(([dir, a]) => [dir.split("/").at(-1), a.address]));

test("a label puts an agent on its task, wherever the agent is", () => {
  const x = inMain("x", "in-progress"), y = inMain("y", "open"), other = { ...x, dir: "/r/trees/a/.agents/tasks/z" };
  assert.deepEqual(marks([x, y, other], agent("t1", { task: y.dir }), agent("t2", { task: other.dir }), agent("t3", { task: x.dir, cwd: "/elsewhere" })),
    { y: "t1", z: "t2", x: "t3" });
});

test("without a label, an agent on main is on no task", () => {
  const own = inMain("own", "in-progress", { ownBranch: true });
  assert.deepEqual(marks([inMain("x", "in-progress"), own], agent("t1")), {});
});

test("without a label, an agent is on the unfinished task of its branch", () => {
  const a = inMain("a", "open", { branch: "ana/a", ownBranch: true }), there = agent("t1", { cwd: "/r/trees/a/src" });
  assert.deepEqual(marks([a, inMain("x", "in-progress")], there), { a: "t1" });
  assert.deepEqual(marks([a, inMain("b", "done", { branch: "ana/a", ownBranch: true })], there), { a: "t1" });
  assert.deepEqual(marks([a, inMain("b", "open", { branch: "ana/a", ownBranch: true })], there), {}, "two tasks have the branch");
  assert.deepEqual(marks([{ ...a, ownBranch: false }], there), {}, "the task has no Branch: line");
  assert.deepEqual(marks([{ ...a, status: "done" }], there), {});
  assert.deepEqual(marks([{ ...a, branch: null }], agent("t1", { cwd: "/r/trees/none" }), agent("t2", { cwd: null })), {});
});

test("a label decides alone, also when its task is done or gone", () => {
  const a = inMain("a", "open", { branch: "ana/a", ownBranch: true }), old = inMain("old", "done", { updated: SINCE - 99 * MINUTE });
  const there = (task) => agent("t1", { cwd: "/r/trees/a", task });
  assert.deepEqual(marks([a, old], there(old.dir)), {});
  assert.deepEqual(marks([a, old], there("/r/.agents/tasks/gone")), {});
});

test("a done task shows the agent that just finished it, or that works on its pull request", () => {
  const on = (age, more) => marks([inMain("x", "done", { updated: SINCE - age * MINUTE })], agent("t1", { task: "/r/.agents/tasks/x", status: "done", ...more }));
  assert.deepEqual(on(1), { x: "t1" });
  assert.deepEqual(on(31), {});
  assert.deepEqual(on(-1), {}, "changed after the agent finished");
  assert.deepEqual(on(1, { status: "working" }), {});
  assert.deepEqual(on(1, { since: null }), {});
  assert.deepEqual(on(99, { status: "working", pull: "acme/shop#4" }), { x: "t1" });
});

test("of several agents, a labelled one comes first, then the most urgent, and never an idle one", () => {
  const a = inMain("a", "in-progress", { branch: "ana/a", ownBranch: true });
  const on = (...list) => marks([a], ...list.map(([status, task]) => agent(status, { status, cwd: "/r/trees/a", task: task ? a.dir : null }))).a;
  assert.equal(on(["blocked"], ["working", true]), "working");
  assert.equal(on(["working"], ["done"], ["blocked"]), "blocked");
  assert.equal(on(["idle", true], ["working"], ["done"]), "done");
  assert.equal(on(["idle", true]), undefined);
});

test("the idle agent to go back to: only one with the task's label, the last one that changed", () => {
  const x = inMain("x", "in-progress"), y = inMain("y", "done");
  const on = (...agents) => Object.fromEntries([...idleOn([x, y], agents.map(([address, task, more]) => agent(address, { status: "idle", task, ...more })))].map(([dir, a]) => [dir, a.address]));
  assert.deepEqual(on(["t1", x.dir, { since: 1 }], ["t2", x.dir, { since: 2 }]), { [x.dir]: "t2" });
  assert.deepEqual(on(["t1", y.dir]), { [y.dir]: "t1" }, "also on a done task");
  assert.deepEqual(on(["t1", null], ["t2", "/r/.agents/tasks/gone"], ["t3", x.dir, { status: "working" }]), {});
});

test("your instructions replace the default ones", () => {
  const task = { title: "A", slug: "eng-1-a", checkout: "/r" }, known = [{ key: "claude", installed: true, run: ["claude"] }];
  assert.equal(startTab(task, known, { prompts: { continueTask: "Plan first." } }).task, "Continue the task in .agents/tasks/eng-1-a/. Plan first.");
});

test("starts Claude Code on a task, else the first installed agent", () => {
  const task = { title: "Export orders", slug: "eng-1-export", checkout: "/r/trees/a" };
  const agent = (key, installed) => ({ key, installed, run: [key] });
  const tab = startTab(task, [agent("pi", true), agent("claude", true)]);
  assert.deepEqual([tab.name, tab.folder, tab.argv], ["Export orders", "/r/trees/a", ["claude"]]);
  assert.match(tab.task, /\.agents\/tasks\/eng-1-export\/.*todo\.md/);
  assert.deepEqual(startTab(task, [agent("codex", false), agent("pi", true), agent("claude", false)]).argv, ["pi"]);
  assert.equal(startTab(task, [agent("claude", false)]), null);
});

test("a new agent switches to the task's branch, and plans a task without steps", () => {
  const known = [{ key: "claude", installed: true, run: ["claude"] }], done = [{ text: "a", state: "now" }];
  const task = { title: "A", slug: "a", checkout: "/r", source: "ENG-1 (https://linear.app/a/issue/ENG-1)", branch: "ana/eng-1-a", onBranch: false, steps: [] };
  const message = (more) => startTab({ ...task, ...more }, known, { prompts: { continueTask: "Go." } }).task;
  assert.match(message(), /^Continue the task in \.agents\/tasks\/a\/\. .*no steps yet.*read its issue, ENG-1 \(https:\/\/linear\.app\/a\/issue\/ENG-1\)\..*Work on the branch ana\/eng-1-a\..* Go\.$/);
  assert.doesNotMatch(message({ source: null }), /issue/);
  assert.doesNotMatch(message({ onBranch: true }), /branch/);
  assert.doesNotMatch(message({ steps: done }), /no steps/);
  assert.equal(message({ steps: done, onBranch: true }), "Continue the task in .agents/tasks/a/. Go.");
  assert.equal(message({ steps: done, branch: null, onBranch: true }), "Continue the task in .agents/tasks/a/. Go.");
});

test("starts where the task's branch is checked out, with the task's full folder", () => {
  const task = { title: "A", slug: "a", dir: "/ws/.agents/tasks/a", checkout: "/ws", branch: "ana/a", onBranch: false, place: "/ws/shop/trees/a" };
  const tab = startTab(task, [{ key: "claude", installed: true, run: ["claude"] }], { prompts: { continueTask: "Go." } });
  assert.deepEqual([tab.folder, tab.task, tab.labels.task], ["/ws/shop/trees/a", "Continue the task in /ws/.agents/tasks/a/. Go.", "/ws/.agents/tasks/a"]);
});

test("starts the agent you chose with its flags, else the usual one", () => {
  const known = ["pi", "claude", "codex"].map((key) => ({ key, installed: key !== "codex", run: [key] }));
  const args = { claude: ["--permission-mode", "plan"], pi: ["-x"] };
  const argv = (settings) => startTab({ title: "A", slug: "a", checkout: "/r" }, known, settings).argv;
  assert.deepEqual(argv({ agent: "pi", args }), ["pi", "-x"]);
  assert.deepEqual(argv({ agent: "codex", args }), ["claude", "--permission-mode", "plan"]);
  assert.deepEqual(argv({ agent: null, args: {} }), ["claude"]);
});

test("the start button says Continue on a task in progress", () => {
  const button = (status) => startTab({ title: "A", slug: "a", checkout: "/r", status }, [{ key: "claude", installed: true, run: ["claude"] }]).button;
  assert.deepEqual(["open", "in-progress", "done"].map(button), ["Start agent", "Continue", "Start agent"]);
});

test("labels a new agent with its task, and its issue when it is known", () => {
  const task = { title: "A", slug: "a", dir: "/r/.agents/tasks/a", checkout: "/r" }, known = [{ key: "claude", installed: true, run: ["claude"] }];
  assert.deepEqual(startTab(task, known).labels, { task: task.dir });
  assert.deepEqual(startTab(task, known, {}, { id: "ENG-1", uuid: "u-1" }).labels, { task: task.dir, issue: "u-1" });
});
