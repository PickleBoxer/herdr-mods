// Reads what several mods show and shares it, so each of them doesn't ask on its own. Draws nothing yet.
// It only runs while a layout shows it: layouts/tasks.json has it in the bottom row.
//
//   shared("status.linear")   { key, issues, error }: your open Linear issues, with the key of the focused
//                             folder. Null until the first answer there. See parseLinear in linear.js.

import { View, div } from "gpui-kit";
import { checking, exec, focused, panes, setShared, shared, spaces, window } from "herdr";
import { LINEAR, parseLinear } from "./linear.js";

const POLL = 5000, LINEAR_POLL = 180_000;

// The focused pane's folder and machine, as in agent-tasks.
function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}

// Setting a shared value redraws every mod, so only when it changed.
function publish(key, value) {
  if (JSON.stringify(shared(key) ?? null) !== JSON.stringify(value)) setShared(key, value);
}

export default class Status extends View {
  init(_props, cx) {
    this.linear = new Map(); // { at, running, value } by folder: folders can have different keys.
    if (checking()) return;
    cx.timer.every(POLL, (cx) => this.refresh(cx));
    this.refresh(cx);
  }

  refresh(cx) {
    if (window()?.visible === false) return;
    const { cwd, on } = location();
    if (!cwd) return;
    const id = JSON.stringify([on, cwd]), last = this.linear.get(id);
    publish("status.linear", last?.value ?? null);
    if (last && (last.running || Date.now() - last.at < LINEAR_POLL)) return;
    const next = { at: Date.now(), running: true, value: last?.value ?? null };
    this.linear.set(id, next);
    cx.spawn(async () => {
      const r = await exec("sh", LINEAR, { cwd, on }).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
      const value = parseLinear(r);
      // After an error, the last issues are still useful.
      next.value = { ...value, issues: value.issues ?? next.value?.issues ?? [] };
      next.running = false;
      const now = location();
      if (id === JSON.stringify([now.on, now.cwd])) publish("status.linear", next.value);
    });
  }

  render() { return div(); }
}
