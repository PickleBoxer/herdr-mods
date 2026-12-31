import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { activeFolder, openRun, setUpWithClaude, spaceFolders } from "../../mods/scheduled-tasks/panel/open.js";

const TASK = { name: "example", folder: "/code/app" };
const RUN = { status: "finished", session: "s1", terminal: "t1" };
const TERMINAL = { address: "t1", state: "live", argv: ["claude", "--session-id", "s1", "--", "/example"] };
const space = (id, more) => ({ id, folder: "/", machine: null, active: false, tabs: [{ id: `${id}-1` }, { id: `${id}-2` }], ...more });
// The folder is where a space was made, not where its terminals are now.
const SPACES = [space("active", { folder: "/code/app", active: true }), space("remote", { machine: "server" }), space("app")];
const PANES = [
  { tab: "active-1", terminal: null, mod: "files" },
  { tab: "active-1", terminal: "t20", cwd: "/code/other" },
  { tab: "active-2", terminal: "t21", cwd: "/code/app" },
  { tab: "remote-1", terminal: "server/t1", cwd: "/code/app" },
  { tab: "app-1", terminal: "t22", cwd: "/code/app" },
];
const open = ({ run = RUN, task = TASK, ...herdr } = {}) =>
  openRun(run, task, { layout: null, panes: PANES, spaces: SPACES, terminals: [], ...herdr });
const steps = (options) => open(options).steps;

test("goes to the run's terminal, and gives it a tab when it has none", () => {
  const terminals = [{ address: "t0", state: "live" }, TERMINAL];
  assert.deepEqual(steps({ terminals, panes: [{ terminal: "t1" }] }), [["agent.focus", { terminal: "t1" }]]);
  assert.deepEqual(steps({ terminals }), [["space.select", { id: "app" }], ["terminal.keep", { terminal: "t1" }]]);
});

test("continues the conversation in a new tab when the terminal is gone", () => {
  const resumed = [["tab.new", { name: "example", space: "app", folder: "/code/app", argv: ["claude", "--resume", "s1"] }]];
  assert.deepEqual(steps(), resumed);
  assert.deepEqual(steps({ terminals: [{ ...TERMINAL, state: "finished" }] }), resumed);
  // Another program can have the address after a restart of herdr-core.
  assert.deepEqual(steps({ terminals: [{ ...TERMINAL, argv: ["zsh"] }] }), resumed);
  assert.deepEqual(steps({ terminals: [{ ...TERMINAL, address: "server/t1" }] }), resumed);
});

test("a conversation that was continued is not opened twice", () => {
  // Herdr starts a tab's program in a shell, which stays open after it.
  const argv = ["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "claude", "--resume", "s1"];
  const inTab = (shell) => ({ terminals: [{ address: "t9", state: "live", argv, program: { shell } }], panes: [{ terminal: "t9" }] });
  assert.deepEqual(steps(inTab(false)), [["agent.focus", { terminal: "t9" }]]);
  assert.equal(steps(inTab(true))[0][0], "tab.new");
});

test("opens in the space whose first terminal is in the task's folder, else in the shown one, else in a new one here", () => {
  const spaceOf = (spaces) => { const [[name, args]] = steps({ spaces }); return [name, args.space ?? args.machine]; };
  assert.deepEqual(spaceOf(SPACES), ["tab.new", "app"]);
  assert.deepEqual(spaceOf(SPACES.slice(0, 2)), ["tab.new", "active"]);
  assert.deepEqual(spaceOf([{ ...SPACES[1], active: true }]), ["space.new", ""]);
  assert.deepEqual(spaceOf([]), ["space.new", ""]);
});

test("leaves the board, which hides the terminals", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../agent-tasks/layouts/tasks.json", import.meta.url), "utf8"));
  assert.equal(steps({ layout }).length, 1);
  const find = (node, id) => node.id === id ? node : (node.children ?? []).map((child) => find(child, id)).find(Boolean);
  find(layout, "main-stack").active = "board";
  assert.deepEqual(steps({ layout })[0], ["layout.select", { stack: "main-stack", child: "main" }]);
  find(layout, "main-stack").active = "scheduled";
  assert.deepEqual(steps({ layout })[0], ["layout.select", { stack: "main-stack", child: "main" }]);
});

test("nothing to open without a conversation or its folder", () => {
  assert.equal(open({ run: { ...RUN, session: null } }), null);
  assert.equal(open({ task: { ...TASK, folder: null } }), null);
  assert.ok(open({ task: { ...TASK, folder: null }, terminals: [TERMINAL] }));
});

test("a new task gets the folder where the active space's first terminal is", () => {
  const folder = (more, panes = PANES) => activeFolder({ panes, spaces: [space("app"), space("active", { active: true, ...more })] });
  assert.equal(folder(), "/code/other");
  assert.equal(folder({ folder: "/code/made" }, []), "/code/made");
  assert.equal(folder({ folder: "" }, []), null);
  assert.equal(folder({ machine: "server" }), null);
  assert.equal(activeFolder({ panes: PANES, spaces: [space("app")] }), null);
});

test("lists the folder of each space on this computer once", () => {
  const spaces = [...SPACES, space("twin", { folder: "/code/app" }), space("empty", { folder: "" })];
  assert.deepEqual(spaceFolders({ panes: PANES, spaces }), ["/code/other", "/code/app"]);
});

test("sets up a task with Claude in the folder's space, with what the person wrote so far", () => {
  const steps = (text, spaces = SPACES) => setUpWithClaude({ folder: "/code/app", text }, { layout: null, panes: PANES, spaces });
  const tab = (prompt) => ({ folder: "/code/app", argv: ["claude", prompt] });
  assert.deepEqual(steps(" \n"), [["tab.new", { ...tab("/schedule-task"), space: "app" }]]);
  assert.deepEqual(steps("List the PRs\nin short\n"), [["tab.new", { ...tab("/schedule-task List the PRs\nin short"), space: "app" }]]);
  assert.deepEqual(steps("", []), [["space.new", { ...tab("/schedule-task"), machine: "" }]]);
});
