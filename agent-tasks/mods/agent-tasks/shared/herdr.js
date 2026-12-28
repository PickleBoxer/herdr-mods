// What several views do through Herdr.

import { agents, appHome, checking, exec, focused, hc, knownAgents, layout, notify, openOverlay, panes, props, run, setShared, shared, spaces, terminals, window } from "herdr";
import { listedIssue } from "./issues.js";
import { listed } from "./pulls.js";
import { errorOf, failedRun } from "./shell.js";
import { shownIn, stepsTo } from "./show.js";

export const activeSpace = () => spaces().find((s) => s.active);

// A tab starts on its space's machine, so not when the work is on another one.
export const canOpenTab = (on) => { const space = activeSpace(); return Boolean(space) && space.machine === on; };

// The same as in Herdr's changes mod.
export function location() {
  const space = activeSpace(), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}

// On every machine, with the terminal's labels task, issue and pull. An agent without a pane has no cwd.
export function allAgents() {
  const all = panes(), terms = new Map(terminals().map((x) => [x.address, x]));
  return agents().map(({ address, status, since, pane, space_name, tab_name, pane_name, title, program }) => {
    const { task = null, issue = null, pull = null } = terms.get(address)?.labels ?? {};
    const at = all.find((p) => p.pane === pane);
    return { address, status, since, on: address.includes("/") ? address.split("/")[0] : null, task, issue, pull,
      cwd: at?.cwd ?? null, branch: at?.branch ?? null, space: space_name, tab: tab_name, name: pane_name, title, program };
  });
}

// Panes() doesn't say which panel a pane has, so any pane of this mod in the shown tab counts.
export function visible(panel) {
  if (window()?.visible === false) return false;
  if (props()?.overlay) return true;
  const tab = activeSpace()?.tabs.find((x) => x.active)?.id;
  if (panes().some((p) => p.tab === tab && p.mod === "agent-tasks")) return true;
  return shownIn(layout(), panel) ?? false;
}

export function everyWhileVisible(cx, panel, ms, run) {
  if (!checking()) cx.timer.every(ms, (cx) => { if (visible(panel)) run(cx); });
}

export const redrawAges = (cx, panel) => everyWhileVisible(cx, panel, 60_000, (cx) => cx.notify());

export const openUrl = (url) => exec("sh", ["-c", 'open "$1" || xdg-open "$1"', "sh", url]);

const SHOW = "agent-tasks.show";

export const hasPanel = (panel) => stepsTo(layout(), panel) !== null;

export function showPanel(panel, pick) {
  const steps = stepsTo(layout(), panel);
  if (!steps) return false;
  setShared(SHOW, { panel, pick });
  for (const [name, args] of steps) run(name, args);
  return true;
}

// The stack in layouts/tasks.json that shows either the terminals or the board.
const STACK = "main-stack";

export const panelShown = (panel) => shownIn(layout(), panel) === true;

// The focused pane gets the keyboard back from the board.
function showTerminals() {
  if (!panelShown("board")) return;
  run("layout.select", { stack: STACK, child: "main" });
  const pane = focused()?.pane;
  if (pane) run("pane.focus", { pane });
}

export function switchBoard() {
  if (panelShown("board")) showTerminals();
  else for (const [name, args] of stepsTo(layout(), "board") ?? []) run(name, args);
}

// The board can hide the terminal of an agent that already has the focus.
export function goToAgent(address) {
  showTerminals();
  run("agent.focus", { terminal: address });
}

export function openIssue(key, url) {
  const issue = listedIssue(shared("status.linear"), key);
  if (!issue || !showPanel("linear", issue.uuid)) openUrl(url);
}

export function openPull(url) {
  if (!listed(shared("status.pulls")).some((x) => x.url === url) || !showPanel("pulls", url)) openUrl(url);
}

// For a panel's render. Picked gets what a link asked the panel to pick.
export function takePick(cx, panel, picked) {
  if (checking() || shared(SHOW)?.panel !== panel) return;
  cx.spawn(async (cx) => {
    const asked = shared(SHOW);
    if (asked?.panel !== panel) return;
    setShared(SHOW, null);
    picked(asked.pick);
    cx.notify();
  });
}

const OPEN_TAB = 'command -v herdr-app >/dev/null || exit 127; HERDR_APP_HOME="$1" exec herdr-app do tab.new "$2"';

// Takes the arguments of tab.new, and labels as { name: value }. Throws when the tab can't open.
export async function openAgentTab({ labels, ...tab }) {
  const r = await exec("sh", ["-c", OPEN_TAB, "sh", appHome(), JSON.stringify(tab)]);
  if (r.code === 127) {
    run("tab.new", tab);
    return void notify({ title: "The agent started without labels", level: "error",
      body: "herdr-app isn't in the PATH, so the panels may not show what this agent works on" });
  }
  let answer = null;
  try { answer = JSON.parse(r.stdout); } catch {}
  if (r.code !== 0) throw new Error(answer?.error ?? errorOf(r));
  const args = Object.entries(labels).map(([name, value]) => `${name}=${value}`);
  const set = answer?.terminal ? await hc(["label", answer.terminal, ...args]).catch(failedRun)
    : { code: 1, stderr: "Herdr didn't say which terminal it started" };
  if (set.code !== 0) notify({ title: "The agent started without labels", body: set.stderr.trim(), level: "error" });
}

// TabFor gets the known agents and the settings. It returns what openAgentTab takes, text, the end of task that the
// person can edit, and optionally button, or null without an agent.
export function startAgent(view, cx, { space, on }, tabFor) {
  if (view.starting) return;
  view.starting = true;
  cx.spawn(async () => {
    try {
      const settings = shared("status.settings") ?? {}, tab = tabFor(await knownAgents({ on }), settings);
      if (!tab) notify({ title: "Cannot start an agent", body: "No agent is installed on this machine", level: "error" });
      else {
        const { text, button, ...args } = tab, start = { space, ...args };
        if (settings.editBeforeStart) openOverlay({ mod: "agent-tasks", kind: "dialog", width: 600, props: { panel: "settings", start, text, button } });
        else await openAgentTab(start);
      }
    } catch (e) { notify({ title: "Cannot start an agent", body: String(e), level: "error" }); }
    view.starting = false;
  });
}
