// Reads what several mods show and shares it, so each of them doesn't ask on its own. Draws nothing yet.
// It only runs while a layout shows it: layouts/tasks.json has it in the bottom row.
//
//   shared("status.linear")   { key, issues, named, error, cwd, on }: Linear issues, read with the key of the
//                             focused folder, cwd on machine on. Null until the first answer there. See parseLinear in linear.js.
//   shared("status.linear.want")   { at, ids }: set by a mod to get the issues with these keys in named. At is
//                             the folder they are for, as JSON.stringify([machine, folder]).

import { View, div } from "gpui-kit";
import { checking, exec, focused, panes, setShared, shared, spaces, window } from "herdr";
import { linearArgs, parseLinear } from "./linear.js";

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
    this.linear = new Map(); // { at, running, ids, value } by folder: folders can have different keys.
    if (checking()) return;
    cx.timer.every(POLL, (cx) => this.refresh(cx));
    this.refresh(cx);
  }

  refresh(cx) {
    if (window()?.visible === false) return;
    const { cwd, on } = location();
    if (!cwd) return;
    const id = this.shown = JSON.stringify([on, cwd]), last = this.linear.get(id);
    publish("status.linear", last?.value ?? null);
    // Another folder's keys can belong to another Linear workspace, so they aren't sent.
    const want = shared("status.linear.want"), ids = want?.at === id ? want.ids : last?.ids ?? [];
    if (last?.running) return;
    if (last && Date.now() - last.at < LINEAR_POLL && ids.every((x) => last.ids.includes(x))) return;
    const next = { at: Date.now(), running: true, ids, value: last?.value ?? null };
    this.linear.set(id, next);
    cx.spawn(async () => {
      const r = await exec("sh", linearArgs(ids), { cwd, on }).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
      const value = parseLinear(r);
      // After an error, the last issues are still useful.
      next.value = { ...value, issues: value.issues ?? next.value?.issues ?? [], named: value.named ?? next.value?.named ?? [], cwd, on };
      next.running = false;
      const now = location();
      if (id === JSON.stringify([now.on, now.cwd])) publish("status.linear", next.value);
    });
  }

  // Also runs when the focus moves. Then the issues must follow at once, because agents start in their folder.
  render(cx) {
    const { cwd, on } = location();
    if (!checking() && cwd && JSON.stringify([on, cwd]) !== this.shown) cx.spawn(async (cx) => this.refresh(cx));
    return div();
  }
}
