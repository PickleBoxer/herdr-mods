import assert from "node:assert/strict";
import { test } from "node:test";
import { agentTitle, canBegin, cardTitle, cardsOf, columns, detailsOf } from "../../mods/agent-tasks/board/cards.js";

const agent = (address, status, more) => ({ address, status, since: 1, on: null, cwd: "/r", branch: null, task: null, issue: null, pull: null, title: address, ...more });
const issue = (id, type = "unstarted", more) => ({ id, uuid: `u-${id}`, previous: [], title: `Issue ${id}`, state: { unstarted: "Todo", started: "In Progress", backlog: "Backlog", triage: "Triage" }[type], type, priority: 0, ...more });
const pull = (number, more) => ({ repo: "acme/shop", source: "acme/shop", number, url: `https://github.com/acme/shop/pull/${number}`, title: `Pull ${number}`, branch: `b-${number}`,
  requested: false, draft: false, review: null, conflicts: false, checks: "passed", ...more });
const link = (issue, number) => ({ pull: `acme/shop#${number}`, url: pull(number).url, issue });
const task = (slug, more) => ({ dir: `/r/.agents/tasks/${slug}`, source: null, status: "in-progress", branch: "main", ownBranch: false, updated: 1, ...more });

// Each card as "issue pull agent", by column.
function board({ agents = [], issues = [], named = [], attached = [], pulls = [], tasks = [], checkouts = [], on = null }) {
  const cards = cardsOf({ agents, linear: { issues, named, attached }, pulls, tasks, checkouts, on });
  const text = (c) => [c.issue?.id, ...c.pulls.map((x) => `#${x.number}`), ...c.agents.map((a) => a.address)].filter(Boolean).join(" ");
  return Object.fromEntries(columns(cards).filter((c) => c.cards.length).map((c) => [c.id, c.cards.map(text)]));
}

test("agents without an issue or pull request: waiting and finished ones need you, idle ones have no card", () => {
  assert.deepEqual(board({ agents: [agent("a", "working"), agent("b", "idle"), agent("c", "done"), agent("d", "blocked"), agent("e", "blocked", { since: 2 })] }),
    { needs: ["e", "d", "c"], progress: ["a"] });
});

test("issues without an agent: by their state, the urgent ones first, blocked ones last, and no backlog or triage", () => {
  assert.deepEqual(board({ issues: [issue("A-1"), issue("A-2", "unstarted", { priority: 1 }), issue("A-3", "backlog"), issue("A-4", "triage"), issue("A-5", "started"),
    issue("A-6", "started", { state: "In Review" }), issue("A-7", "started", { state: "Blocked", priority: 1 })] }),
  { progress: ["A-5", "A-7"], review: ["A-6"], todo: ["A-2", "A-1"] });
});

test("your pull requests are in review, those to fix first, drafts in progress, and review requests have no card", () => {
  assert.deepEqual(board({ pulls: [pull(1), pull(2, { checks: "failed" }), pull(3, { draft: true }), pull(4, { requested: true })] }),
    { review: ["#2", "#1"], progress: ["#3"] });
});

test("an agent, its issue and its pull request are one card, in the agent's column", () => {
  const issues = [issue("A-1", "started")], pulls = [pull(1)], attached = [link({ ...issues[0], title: "copy" }, 1)];
  const on = (more, status = "blocked") => board({ issues, pulls, attached, agents: [agent("a", status, more)] });
  assert.deepEqual(on({ issue: "u-A-1" }), { needs: ["A-1 #1 a"] }, "the label of the issue");
  assert.deepEqual(on({ pull: "acme/shop#1" }), { needs: ["A-1 #1 a"] }, "the label of the pull request");
  assert.deepEqual(on({ branch: "b-1" }), { needs: ["A-1 #1 a"] }, "the pull request's branch");
  assert.deepEqual(on({ branch: "ana/a-1-export" }), { needs: ["A-1 #1 a"] }, "the issue's key in the branch");
  assert.deepEqual(on({ branch: "main" }), { needs: ["a"], review: ["A-1 #1"] }, "nothing in common");
  assert.deepEqual(on({ branch: "b-1" }, "working"), { progress: ["A-1 #1 a"] });
  assert.deepEqual(on({ branch: "b-1" }, "idle"), { review: ["A-1 #1 a"] }, "an idle one doesn't move the card");
});

test("an agent on a task: by the task's issue, else by the pull request of its branch, on the folder's machine only", () => {
  const tasks = [task("a", { source: "A-1" }), task("b", { branch: "b-1", ownBranch: true })], issues = [issue("A-1")], pulls = [pull(1)];
  const on = (dir, more) => board({ tasks, issues, pulls, agents: [agent("a", "working", { task: dir, ...more })] });
  assert.deepEqual(on(tasks[0].dir), { progress: ["A-1 a"], review: ["#1"] });
  assert.deepEqual(on(tasks[1].dir), { progress: ["#1 a"], todo: ["A-1"] });
  assert.deepEqual(on(tasks[0].dir, { on: "vps" }), { progress: ["a"], review: ["#1"], todo: ["A-1"] });
});

test("what the agent was started on comes before its branch", () => {
  assert.deepEqual(board({ issues: [issue("A-1"), issue("A-2")], agents: [agent("a", "working", { issue: "u-A-1", branch: "a-2-x" })] }),
    { progress: ["A-1 a"], todo: ["A-2"] });
});

test("a branch that two pull requests have says nothing", () => {
  assert.deepEqual(board({ pulls: [pull(1, { branch: "x" }), pull(2, { branch: "x", repo: "acme/web" })], agents: [agent("a", "working", { branch: "x" })] }),
    { progress: ["a"], review: ["#1", "#2"] });
});

test("one card for an issue with several pull requests and agents, in the most urgent one's column", () => {
  const issues = [issue("A-1", "started")];
  assert.deepEqual(board({ issues, pulls: [pull(1, { branch: "a-1-api" }), pull(2, { branch: "a-1-web" })],
    agents: [agent("a", "working", { branch: "a-1-api" }), agent("b", "blocked", { branch: "a-1-web" }), agent("c", "idle", { issue: "u-A-1" })] }), { needs: ["A-1 #1 #2 b a"] });
});

test("a backlog issue or a review request gets a card only through an active agent", () => {
  const issues = [issue("A-1", "backlog")], pulls = [pull(1, { requested: true })];
  const on = (status) => board({ issues, pulls, agents: [agent("a", status, { issue: "u-A-1" }), agent("b", status, { pull: "acme/shop#1" })] });
  assert.deepEqual(on("working"), { progress: ["A-1 a", "#1 b"] });
  assert.deepEqual(on("idle"), {});
});

test("nothing is read yet", () => {
  assert.deepEqual(cardsOf({ agents: [], linear: null, pulls: [], tasks: [], checkouts: [], on: null }), []);
});

test("a card is called after its issue, else its pull request, else its agent", () => {
  const card = { issue: issue("A-1"), pulls: [pull(1)], agents: [agent("a", "working")] };
  assert.deepEqual([card, { ...card, issue: null }, { ...card, issue: null, pulls: [] }].map(cardTitle), ["Issue A-1", "Pull 1", "a"]);
});

test("a name that a person gave wins over the agent's title", () => {
  const program = { name: "Claude Code" }, title = "✳ Export orders";
  assert.equal(agentTitle({ name: "mine", tab: "tab", title, program }), "mine");
  assert.equal(agentTitle({ name: null, tab: "tab", title, program }), "tab");
  assert.equal(agentTitle({ name: null, tab: "2", title, program }), "Export orders");
  assert.equal(agentTitle({ name: null, tab: "Claude Code", title, program }), "Export orders");
  assert.equal(agentTitle({ name: null, tab: "2", title: "✳", program }), "Claude Code");
});

test("a card's details: its issue when the Linear panel lists it, else its pull request, else its agent's task", () => {
  const mine = issue("A-1"), other = issue("A-2"), linear = { issues: [mine], named: [other] }, dir = "/r/.agents/tasks/a";
  assert.deepEqual(detailsOf({ issue: mine, pulls: [pull(1)], task: dir }, linear), { panel: "linear", pick: "u-A-1" });
  assert.deepEqual(detailsOf({ issue: other, pulls: [pull(1)], task: dir }, linear), { panel: "pulls", pick: pull(1).url });
  assert.deepEqual(detailsOf({ issue: null, pulls: [], task: dir }, linear), { panel: "tasks", pick: dir });
  assert.equal(detailsOf({ issue: null, pulls: [], task: null }, linear), null);
});

test("a card knows its agent's task", () => {
  const tasks = [task("a")], on = (more) => cardsOf({ agents: [agent("a", "working", more)], linear: null, pulls: [], tasks, checkouts: [], on: null })[0].task;
  assert.equal(on({ task: tasks[0].dir }), tasks[0].dir);
  assert.equal(on({}), null);
});

test("an agent can start from a card with only an issue that is unstarted or in progress", () => {
  const can = (issue, more) => canBegin({ issue, pulls: [], agents: [], ...more });
  assert.deepEqual([can(issue("A-1")), can(issue("A-1", "started"))], [true, true]);
  assert.deepEqual([can(issue("A-1", "started", { state: "Blocked" })), can(issue("A-1", "started", { state: "In Review" })), can(null)], [false, false, false]);
  assert.deepEqual([can(issue("A-1"), { pulls: [pull(1)] }), can(issue("A-1"), { agents: [agent("a", "idle")] })], [false, false]);
});
