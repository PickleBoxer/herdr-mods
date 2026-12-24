// node --test agent-tasks/tests/tasks/agents.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { PROMPTS, agentsOn, fixesCi, namedTask, question, startTab } from "../../mods/agent-tasks/tasks/agents.js";
import { parseCheckouts } from "../../mods/agent-tasks/tasks/tasks.js";
import { PROMPTS as PULLS_PROMPTS } from "../../mods/agent-tasks/pulls/checkouts.js";

test("an agent that names no task is on one in progress in its checkout", () => {
  const output = "\x1eC/r\n\x1eW/r\n\x1eW/r/trees/a\n\x1eBfeat/a\n\x1eW/r/trees/empty\n";
  assert.deepEqual(parseCheckouts(output), ["/r", "/r/trees/a", "/r/trees/empty"]);
  const task = (dir, checkout, status) => ({ dir, checkout, status });
  const tasks = [task("m1", "/r", "in-progress"), task("m2", "/r", "in-progress"), task("a0", "/r/trees/a", "open"), task("a1", "/r/trees/a", "in-progress")];
  const on = (...folders) => [...agentsOn(tasks, parseCheckouts(output), folders.map((cwd) => ({ cwd, status: "blocked" })))].map(([dir, a]) => [dir, a.cwd]);
  assert.deepEqual(on("/r"), [["m1", "/r"]]);
  assert.deepEqual(on("/r/trees/a/src", "/r/src"), [["a1", "/r/trees/a/src"], ["m1", "/r/src"]]);
  assert.deepEqual(on("/r", "/r/src"), [["m1", "/r"]]);
  assert.deepEqual(on("/r/trees/empty", "/r2", null), []);
});

test("agents on several tasks in one checkout", () => {
  const since = 1_700_000_000_000, m = 60_000;
  const task = (slug, status, age) => ({ dir: slug, slug, checkout: "/r", status, updated: since - age * m });
  const tasks = [task("a", "in-progress", 50), task("b", "in-progress", 5), task("c", "open", 9), task("d", "done", 2), task("e", "done", 99)];
  const on = (...list) => Object.fromEntries([...agentsOn(tasks, ["/r"], list.map(([address, slug, status = "working"]) => ({ address, slug, status, cwd: "/r", since })))]
    .map(([dir, a]) => [dir, a.address]));
  assert.deepEqual(on(["t1", "a"], ["t2", "b"], ["t3", "c"]), { a: "t1", b: "t2", c: "t3" });
  assert.deepEqual(on(["t1", null]), { b: "t1" }, "the one that changed last");
  assert.deepEqual(on(["t1", null], ["t2", "b"]), { a: "t1", b: "t2" }, "not one another agent names");
  assert.deepEqual(on(["t1", "d", "done"]), { d: "t1" }, "just finished, before the ones in progress");
  assert.deepEqual(on(["t1", "e", "done"]), { b: "t1" }, "done long ago, so it is on something else");
  assert.deepEqual(on(["t1", "d"]), { b: "t1" }, "still working after its task was done");
  assert.deepEqual(on(["t1", "gone"]), { b: "t1" });
});

test("the task a terminal names: its label, else its start message", () => {
  const started = { argv: ["claude", startTab({ title: "A", slug: "eng-1-a", checkout: "/r" }, [{ key: "claude", installed: true, run: ["claude"] }]).task] };
  assert.equal(namedTask(started), "eng-1-a");
  assert.equal(namedTask({ ...started, labels: { task: "eng-2-b" } }), "eng-2-b");
  assert.equal(namedTask({ argv: ["claude"], labels: { where: "x" } }), null);
  assert.equal(namedTask(undefined), null);
});

test("the most urgent agent shows, and an idle one doesn't", () => {
  const tasks = [{ dir: "a", checkout: "/r", status: "in-progress" }];
  const shown = (...statuses) => agentsOn(tasks, ["/r"], statuses.map((status) => ({ cwd: "/r", status }))).get("a")?.status;
  assert.equal(shown("working", "done", "blocked"), "blocked");
  assert.equal(shown("idle", "working", "done"), "done");
  assert.equal(shown("idle", "working"), "working");
  assert.equal(shown("idle"), undefined);
});

test("a finished agent is on the done task it just changed", () => {
  const since = 1_700_000_000_000, m = 60_000;
  const task = (dir, status, age) => ({ dir, checkout: "/r", status, updated: since - age * m });
  const on = (tasks, agent) => [...agentsOn(tasks, ["/r"], [{ cwd: "/r", status: "done", since, ...agent }]).keys()];
  const old = task("old", "done", 31), earlier = task("earlier", "done", 20), last = task("last", "done", 1);
  assert.deepEqual(on([old, earlier, last]), ["last"]);
  assert.deepEqual(on([last, task("now", "in-progress", 60)]), ["now"]);
  assert.deepEqual(on([old, task("later", "done", -1), task("open", "open", 1)]), []);
  assert.deepEqual(on([last], { status: "working" }), []);
  assert.deepEqual(on([last], { since: null }), []);
});

test("an agent that fixes a task's CI", () => {
  const task = { title: "A", slug: "a", dir: "/r/.agents/tasks/a", checkout: "/r", status: "done", updated: 0 };
  const known = [{ key: "claude", installed: true, run: ["claude"] }];
  const tab = startTab(task, known, { number: 42, url: "https://github.com/acme/shop/pull/42" });
  assert.equal(tab.name, "Fix CI: A");
  assert.match(tab.task, /https:\/\/github\.com\/acme\/shop\/pull\/42\. /);
  const terminal = { argv: ["claude", tab.task] };
  assert.equal(namedTask(terminal), "a");
  assert.equal(fixesCi(terminal), true);
  assert.equal(fixesCi({ ...terminal, labels: { task: "a" } }), true);
  assert.equal(fixesCi({ ...terminal, labels: { task: "b" } }), false);
  assert.equal(fixesCi({ argv: ["claude", startTab(task, known).task] }), false);
  assert.equal(fixesCi(undefined), false);
  // It shows on a done task. Another agent that still names that task doesn't.
  const shown = (fixing) => agentsOn([task], ["/r"], [{ cwd: "/r", status: "working", slug: "a", fixing }]).size;
  assert.equal(shown(true), 1);
  assert.equal(shown(false), 0);
});

test("your instructions replace the default ones, and the panel still knows the task", () => {
  const task = { title: "A", slug: "eng-1-a", checkout: "/r" }, known = [{ key: "claude", installed: true, run: ["claude"] }];
  const pr = { url: "https://github.com/acme/shop/pull/42" };
  // Text that names another task doesn't count.
  const changed = { continueTask: "Plan first. Continue the task in .agents/tasks/other/.", fixCi: "Look at {url} and ask me." };
  const start = { argv: ["claude", startTab(task, known, null, { prompts: changed }).task] }, fix = { argv: ["claude", startTab(task, known, pr, { prompts: changed }).task] };
  assert.equal(start.argv[1], `Continue the task in .agents/tasks/eng-1-a/. ${changed.continueTask}`);
  assert.match(fix.argv[1], /^Fix CI for the task in \.agents\/tasks\/eng-1-a\/\. .*Look at https:\/\/github\.com\/acme\/shop\/pull\/42 and ask me\.$/);
  assert.deepEqual([start, fix].map(namedTask), ["eng-1-a", "eng-1-a"]);
  assert.deepEqual([start, fix].map(fixesCi), [false, true]);
});

test("Fix CI has the same default as in the PRs panel", () => {
  const text = (prompts) => prompts.find((x) => x.id === "fixCi");
  assert.deepEqual(text(PROMPTS), text(PULLS_PROMPTS));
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

test("what a waiting agent asks", () => {
  const line = "─".repeat(60), dashes = "╌".repeat(60), foot = "\n\n tab to amend · esc to cancel\n";
  const history = "❯ Do these:\n  1. one\n  2. two\n\n⏺ Working on it\n";
  assert.equal(question(`${history}${line}\n  Ask · Database\n\n  Which database should\n  the export use?\n    1. Postgres\n       Good for shared access.\n  ❯ 2. SQLite\n       One file.\n    3. Type something else${foot}`),
    "Which database should the export use?");
  assert.equal(question(`${line}\n Create file\n ../a.txt\n\n${dashes}\n  1 hello\n${dashes}\n\n Do you want to create a.txt?\n ❯ 1. Yes\n   2. No${foot}`),
    "Do you want to create a.txt?");
  assert.equal(question(`${line}\n Bash command\n Set the mode\n\n${dashes}\n touch /tmp/a &&\n chmod 700 /tmp/a\n${dashes}\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. No${foot}`),
    "Allow this? touch /tmp/a && chmod 700 /tmp/a");
  assert.equal(question(`${history}${line}\n❯ \n${line}`), null);
  assert.equal(question(""), null);
});

test("starts the agent you chose with its flags, else the usual one", () => {
  const known = ["pi", "claude", "codex"].map((key) => ({ key, installed: key !== "codex", run: [key] }));
  const args = { claude: ["--permission-mode", "plan"], pi: ["-x"] };
  const argv = (settings) => startTab({ title: "A", slug: "a", checkout: "/r" }, known, null, settings).argv;
  assert.deepEqual(argv({ agent: "pi", args }), ["pi", "-x"]);
  assert.deepEqual(argv({ agent: "codex", args }), ["claude", "--permission-mode", "plan"]);
  assert.deepEqual(argv({ agent: null, args: {} }), ["claude"]);
});
