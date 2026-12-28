// What several views do through Herdr: where the person is, the agents, and timers.

import { agents, checking, exec, focused, layout, panes, props, spaces, terminals, window } from "herdr";
import { shownIn } from "./show.js";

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
