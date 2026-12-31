// The panel with the scheduled tasks. It gets everything from the agent-schedule script in bin/.
/* global localStorage */

import { View, div, svg } from "gpui-kit";
import { Button, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, exec, focused, home, layout, openOverlay, panes, props, run, shared, spaces, terminals, theme, watchFolder, window }
  from "herdr";
import { button, popupMenu } from "./editor/controls.js";
import { TaskEditor } from "./editor/dialog.js";
import { SAVED, agentSchedule, changeTask } from "./editor/script.js";
import { activeFolder, openRun } from "./panel/open.js";
import { isShown } from "./panel/shown.js";
import {
  checkoutsIn, details, inProject, lastRun, menuActions, nextRun, pastRun, problems, repeats,
} from "./panel/text.js";

const MINUTE = 60_000;
const FILTERS = { all: "All", project: "This project" };
const savedFilter = () => localStorage.getItem("filter") === "project" ? "project" : "all";

export default class ScheduledTasks extends View {
  init(_props, cx) {
    // The dialog is a copy of this mod, because a mod can only open mods.
    this.editor = props()?.edit ? new TaskEditor(props().edit, props().overlay, cx) : null;
    if (this.editor) return;
    this.tasks = null;
    this.error = null;
    this.readAt = 0; // When the last read started. 0 makes the next render read.
    this.reading = false;
    this.watching = false;
    this.selected = null; // The name of the task that shows its past runs.
    this.unfolded = null; // Whether its details show, once the person chose. Else only for a paused task.
    this.asking = null; // { name, action } that waits for a yes.
    this.menu = null; // The name of the task with the open menu.
    this.menuAt = 0; // Its item that the arrow keys are on.
    this.menuFocus = cx.focus_handle();
    this.menuScroll = ScrollHandle.new();
    this.acting = false;
    this.failed = null; // { name, text } of the last action, when it failed.
    this.project = { cwd: null, checkouts: [] };
    if (checking()) return;
    // Also shows a run whose runner died, a changed task file, and how long ago a run was.
    cx.timer.every(MINUTE, (cx) => { if (visible()) this.read(cx); });
  }

  read(cx) {
    if (checking() || this.reading) return;
    this.reading = true;
    this.readAt = Date.now();
    this.watch(cx);
    cx.spawn(async (cx) => {
      try {
        const r = await agentSchedule("list", "--json");
        if (r.code !== 0) throw new Error(r.stderr.trim() || `exit code ${r.code}`);
        this.tasks = JSON.parse(r.stdout);
        this.error = null;
      } catch (e) {
        this.error = e.message ?? String(e);
      }
      this.reading = false;
      cx.notify();
    });
  }

  act(cx, name, { command, hash }) {
    if (this.acting) return;
    this.acting = true;
    this.failed = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await changeTask(command, name, ...(hash ? [hash] : []));
      } catch (e) {
        this.failed = { name, text: e.message ?? String(e) };
      }
      this.acting = false;
      this.readAt = 0;
      cx.notify();
    });
  }

  // Modal, so that a click beside it doesn't lose what the person wrote.
  edit(edit) {
    openOverlay({ mod: "scheduled-tasks", kind: "dialog", modal: true, width: 580, props: { edit } });
  }

  // The script writes there when a run starts, changes or ends. The folder is missing before the first run, and the next
  // read tries again then.
  watch(cx) {
    if (this.watching) return;
    this.watching = true;
    cx.spawn(async (cx) => {
      try {
        for (;;) {
          await watchFolder(`${home()}/.local/state/agent-schedule`);
          this.readAt = 0;
          cx.notify();
        }
      } catch {
        this.watching = false;
      }
    });
  }

  // The worktrees of the focused folder's repo, or only the folder outside a repo. Tasks run on this computer, so a
  // folder on another machine has none.
  findProject(cx) {
    const cwd = localFolder();
    if (checking() || cwd === this.project.cwd) return;
    this.project = { cwd, checkouts: cwd ? [cwd] : [] };
    if (!cwd) return;
    cx.spawn(async (cx) => {
      const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd }).catch(() => null);
      if (r?.code !== 0 || this.project.cwd !== cwd) return;
      this.project.checkouts = checkoutsIn(r.stdout);
      cx.notify();
    });
  }

  filterButton(t, filter) {
    const on = savedFilter() === filter;
    return Button.new(`filter-${filter}`).flex().h(26).px(8).flex_none().items_center().rounded(7).text_size(12)
      .text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => { localStorage.setItem("filter", filter); cx.notify(); })
      .child(FILTERS[filter]);
  }

  newButton(t) {
    return Button.new("new-task").flex().h(26).px(8).flex_none().items_center().rounded(7).text_size(12).text_color(t.muted)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => this.edit({ folder: activeFolder({ panes: panes(), spaces: spaces() }) })).child("New task");
  }

  task(t, task) {
    const open = this.selected === task.name;
    return v_flex().id(`task-block-${task.name}`).flex_none().gap(6).child(this.card(t, task, open)).children(this.question(t, task))
      .when(open, (el) => el.children(this.detailsFold(t, task)).child(this.pastRuns(t, task)));
  }

  // The menu lies over the card and not in it, and keeps its presses, so that they don't open the task.
  card(t, task, open) {
    const last = lastRun(task), prompt = task.details?.prompt;
    // The past runs already show why the last one failed.
    const shownProblems = problems(open ? { ...task, runs: [] } : task);
    // Not a Button, because text doesn't wrap in one. The height cuts the prompt after two lines.
    const body = v_flex().id(`task-${task.name}`).w_full().px(12).py(10).gap(4).rounded(10).border_1().border_color(t.border)
      .bg(open ? t.selected : t.surface).cursor_pointer().when(!open, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { this.selected = open ? null : task.name; this.unfolded = null; cx.notify(); })
      .child(h_flex().pr(28).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().font_medium().text_color(task.enabled ? t.foreground : t.muted).child(task.name))
        .when(Boolean(last), (el) => el.child(div().flex_none().text_size(11.5).text_color(t[last?.color]).child(last?.text ?? ""))))
      .when(Boolean(prompt), (el) => el.child(div().w_full().max_h(34).overflow_hidden().text_size(12).line_height("17px")
        .text_color(t.muted).child(prompt ?? "")))
      .child(div().w_full().truncate().text_size(11.5).text_color(t.dim)
        .child([nextRun(task), repeats(task)].filter(Boolean).join("  ·  ")))
      .children(shownProblems.map(({ text, color }) => div().text_size(11.5).line_height("16px").text_color(t[color]).child(text)));
    return div().relative().w_full().flex_none().child(body)
      .child(div().absolute().top(6).right(8).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(this.taskMenu(t, task)));
  }

  taskMenu(t, task) {
    const { name } = task, open = this.menu === name, lastRunSteps = this.openLast(task);
    const items = menuActions(task, Boolean(lastRunSteps)).map((action) => ({
      ...action, key: action.command, danger: action.command === "delete",
      blocked: this.acting && action.command !== "open" ? "Wait until the last change is done" : action.blocked,
    }));
    const move = (at, cx) => { this.menuAt = at; this.menuScroll.scroll_to_item(at); cx.notify(); };
    const trigger = h_flex().accessibility_label(`Actions of ${name}`).size(24).flex_none().items_center().justify_center().rounded(6)
      .cursor_pointer().text_color(open ? t.foreground : t.muted).when(open, (el) => el.bg(t.raised)).focus((s) => s.bg(t.raised))
      .hover((s) => s.bg(t.raised).text_color(t.foreground)).child(svg("mods/scheduled-tasks/icons/more.svg").size(15).flex_none());
    return popupMenu(t, `task-menu-${name}`, trigger, items, {
      open, at: this.menuAt, move, focus: this.menuFocus, scroll: this.menuScroll, width: 170, anchor: "top_right",
      setOpen: (open, cx) => { this.menu = open ? name : null; if (open) move(0, cx); cx.notify(); },
      choose: (action, cx) => {
        this.asking = action.confirm ? { name, action } : null;
        if (action.confirm) cx.notify();
        else if (action.command === "open") runSteps(lastRunSteps);
        else if (action.command === "edit") this.edit({ name, hash: task.hash, text: task.text });
        else this.act(cx, name, action);
      },
    });
  }

  // Null when there is nothing to open.
  openLast(task) {
    return task.runs.length ? openRun(task.runs[0], task, herdrNow())?.steps ?? null : null;
  }

  // Returns elements for children(): what waits for a yes, and why the last action failed. Asks here and not with Herdr's
  // "confirm", because that one runs a command of Herdr, which can't pass the task to a mod.
  question(t, task) {
    const { name } = task, action = this.asking?.name === name ? this.asking.action : null;
    const failed = this.failed?.name === name ? [this.failed.text] : [];
    const answer = (yes) => (_e, cx) => { this.asking = null; cx.notify(); if (yes) this.act(cx, name, action); };
    return [
      ...(action ? [v_flex().id(`question-${name}`).flex_none().px(12).py(10).gap(8).rounded(10).border_1().border_color(t.blocked)
        .child(div().w_full().text_size(12).line_height("17px").child(action.confirm))
        .child(h_flex().gap(6).child(button(t, `yes-${name}`, action.label, false, answer(true)))
          .child(button(t, `no-${name}`, "Cancel", false, answer(false))))] : []),
      ...failed.map((text) => div().px(12).text_size(11.5).line_height("16px").text_color(t.blocked).child(text)),
    ];
  }

  // Returns elements for children(). Shown for a paused task, so that the person sees what Resume enables.
  detailsFold(t, task) {
    const lines = details(task), open = this.unfolded ?? !task.enabled;
    if (!lines.length) return [];
    const fold = Button.new(`details-${task.name}`).flex().h(24).mx(8).px(6).flex_none().self_start().items_center().rounded(5)
      .text_size(11.5).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { this.unfolded = !open; cx.notify(); }).child(open ? "Hide details" : "Show details");
    if (!open) return [fold];
    return [fold, v_flex().id(`details-text-${task.name}`).flex_none().px(14).py(4).gap(5).text_size(11.5).line_height("16px")
      .children(lines.map(([label, text]) => h_flex().gap(8).items_start()
        .child(div().w(72).flex_none().text_color(t.dim).child(label))
        .child(div().flex_1().min_w(0).text_color(t.muted).child(text))))];
  }

  pastRuns(t, task) {
    const { name, runs } = task;
    const herdr = herdrNow();
    return v_flex().id(`runs-${name}`).flex_none().ml(13).pl(6).mt(2).mb(6).border_l(1).border_color(t.border).text_size(11.5)
      .when(!runs.length, (el) => el.child(div().px(8).py(4).text_color(t.dim).child("No runs yet")))
      .children(runs.map((past) => {
        const { time, status, color, duration, reason } = pastRun(past), open = openRun(past, task, herdr);
        return v_flex().id(`run-${name}-${past.started}`).flex_none().px(8).py(4).gap(2).rounded(6)
          .when(Boolean(open), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(open?.tooltip ?? "")
            .on_click(() => runSteps(open.steps)))
          .child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(time))
            .child(div().flex_none().text_color(t.dim).child(duration))
            .child(div().flex_none().text_color(t[color]).child(status)))
          .when(Boolean(reason), (el) => el.child(div().line_height("16px").text_color(t.dim).child(reason ?? "")));
      }));
  }

  render(cx) {
    if (this.editor) return this.editor.render();
    if (visible() && (Date.now() - this.readAt > MINUTE || shared(SAVED) > this.readAt)) this.read(cx);
    const t = theme(), filter = savedFilter(), all = this.tasks ?? [];
    if (filter === "project") this.findProject(cx);
    const shown = filter === "all" ? all : all.filter((task) => inProject(task, this.project.checkouts));
    const message = !this.tasks ? (this.error ? null : "Loading tasks…") : !all.length ? "No scheduled tasks yet"
      : !shown.length ? "No scheduled tasks in this project" : null;
    return v_flex().id("scheduled-tasks").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().flex_none().mx(8).mt(8).mb(2).gap(2).children(Object.keys(FILTERS).map((name) => this.filterButton(t, name)))
        .child(div().flex_1()).child(this.newButton(t)))
      .child(v_flex().id("scheduled-list").flex_1().min_h(0).overflow_y_scroll().px(8).pt(4).pb(8).gap(8)
        .when(Boolean(this.error), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.blocked)
          .child(`Cannot read the tasks: ${this.error}`)))
        .when(Boolean(message), (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(message ?? "")))
        .children(shown.map((task) => this.task(t, task))));
  }
}

function herdrNow() {
  return { layout: layout(), panes: panes(), spaces: spaces(), terminals: terminals() };
}

function runSteps(steps) {
  for (const [command, args] of steps) run(command, args);
}

// In an overlay, a pane or a block of the layout.
function visible() {
  if (window()?.visible === false) return false;
  return Boolean(props()?.overlay) || panes().some((pane) => pane.mod === "scheduled-tasks") || isShown(layout());
}

function localFolder() {
  const space = spaces().find((s) => s.active), focus = focused();
  if (space?.machine || focus?.terminal?.includes("/")) return null;
  return focus?.cwd || space?.folder || null;
}
