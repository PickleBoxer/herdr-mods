// Reads what several mods show and shares it, so each of them doesn't ask on its own. Draws nothing yet.
// It only runs while a layout shows it: layouts/tasks.json has it in the bottom row.
//
//   shared("status.linear")   { key, issues, named, error, cwd, on }: Linear issues, read with the key of the
//                             focused folder, cwd on machine on. Null until the first answer there. See parseLinear in linear.js.
//   shared("status.linear.want")   { at, ids }: set by a mod to get the issues with these keys in named. At is
//                             the folder they are for, as JSON.stringify([machine, folder]).
//   shared("status.github")   the pull requests by branch, each { number, url, state } or null. A branch is
//                             JSON.stringify([machine, checkout, branch]). See parsePr in github.js.
//   shared("status.github.want")   the branches to read, set by the mod that shows them.

import { View, div } from "gpui-kit";
import { checking, exec, focused, panes, setShared, shared, spaces, window } from "herdr";
import { PR, parsePr } from "./github.js";
import { linearArgs, parseLinear } from "./linear.js";

const POLL = 5000, LINEAR_POLL = 180_000, PR_POLL = 180_000;

// What the last refresh was for: the focused folder and what mods want.
const wanted = () => { const { cwd, on } = location(); return JSON.stringify([on, cwd, shared("status.linear.want"), shared("status.github.want")]); };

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
    this.prs = new Map(); // { at, running, value } by branch.
    if (checking()) return;
    cx.timer.every(POLL, (cx) => this.refresh(cx));
    this.refresh(cx);
  }

  refresh(cx) {
    if (window()?.visible === false) return;
    this.shown = wanted();
    for (const branch of shared("status.github.want") ?? []) this.readPr(cx, branch);
    this.readLinear(cx);
  }

  // Null when gh is missing or signed out, or the branch has no pull request.
  readPr(cx, branch) {
    const last = this.prs.get(branch);
    if (last && (last.running || Date.now() - last.at < PR_POLL)) return;
    const next = { at: Date.now(), running: true, value: last?.value ?? null }, [on, cwd] = JSON.parse(branch);
    this.prs.set(branch, next);
    cx.spawn(async () => {
      const r = await exec("sh", ["-c", PR], { cwd, on }).catch(() => null);
      try { next.value = r?.code === 0 ? parsePr(r.stdout) : null; } catch { next.value = null; }
      next.running = false;
      publish("status.github", Object.fromEntries([...this.prs].map(([k, x]) => [k, x.value])));
    });
  }

  readLinear(cx) {
    const { cwd, on } = location();
    if (!cwd) return;
    const id = JSON.stringify([on, cwd]), last = this.linear.get(id);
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

  // Also runs when the focus moves or a mod wants more. The issues must follow the focus at once, because agents
  // start in their folder.
  render(cx) {
    if (!checking() && window()?.visible !== false && wanted() !== this.shown) cx.spawn(async (cx) => this.refresh(cx));
    return div();
  }
}
