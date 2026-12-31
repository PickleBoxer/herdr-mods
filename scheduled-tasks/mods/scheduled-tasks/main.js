// The panel with the scheduled tasks. It gets everything from the agent-schedule script in bin/.
/* global localStorage */

import { View, div, svg } from "gpui-kit";
import { Button, Input, InputState, ScrollHandle, Tab, Tabs, h_flex, v_flex } from "gpui-base";
import {
  checking, exec, focused, home, layout, openOverlay, panes, props, run, settings, shared, spaces, terminals, theme, watchFolder, window,
} from "herdr";
import { button, icon, popupMenu } from "./editor/controls.js";
import { TaskEditor } from "./editor/dialog.js";
import { RENAMED, SAVED, agentSchedule, changeTask, setupSteps } from "./editor/script.js";
import { WIDE, taskPage } from "./page/task.js";
import { FILTERS, SORTS, choice, listed } from "./panel/list.js";
import { activeFolder, openRun } from "./panel/open.js";
import { sidebarRow } from "./panel/row.js";
import { isShown } from "./panel/shown.js";
import { TEMPLATES, newTask, templateTime } from "./panel/templates.js";
import { cardActions, checkoutsIn, lastRun, menuActions, nextRun, problems, repeats } from "./panel/text.js";

const MINUTE = 60_000;
const COMPACT = 340; // Under this width, New task is only an icon.
const TABS = { yours: "Yours", templates: "Templates" };
const NEW = [{ key: "claude", label: "Set up with Claude" }, { key: "manual", label: "Set up manually" }];
const OPENED = "scheduled-tasks.opened"; // In shared(): when agent-tabs opened the page.
const ownIcon = (name) => svg(`mods/scheduled-tasks/icons/${name}.svg`).size(15).flex_none();

export default class ScheduledTasks extends View {
  init(_props, cx) {
    this.row = props()?.part === "row";
    if (this.row) return;
    // The dialog is a copy of this mod, because a mod can only open mods.
    this.editor = props()?.edit ? new TaskEditor(props().edit, props().overlay, cx) : null;
    if (this.editor) return;
    this.focus = cx.focus_handle();
    this.opened = null; // The value of OPENED when this copy last took the keyboard.
    this.tasks = null;
    this.error = null;
    this.readAt = 0; // When the last read started. 0 makes the next render read.
    this.reading = false;
    this.watching = false;
    this.selected = null; // The name of the task whose page shows.
    this.width = 0; // Of this view. The page of a task needs it for its columns.
    this.asking = null; // { name, action } that waits for a yes.
    this.tab = "yours";
    this.setupError = null; // Why Claude could not be opened for a new task.
    this.searching = false; // True while the search field shows.
    this.search = InputState.new({ placeholder: "Find a task" });
    this.search.on("change", (_e, cx) => cx.notify());
    this.menu = null; // The id of the open menu.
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
        const renamed = shared(RENAMED);
        if (renamed?.from === this.selected && !this.tasks.some(({ name }) => name === renamed.from)) this.selected = renamed.to;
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

  // Else the keys still go to the terminal behind the page. Not for a popup, which has the keyboard already.
  takeKeyboard(cx) {
    const opened = shared(OPENED);
    if (props()?.overlay || !opened || opened === this.opened || !isShown(layout())) return;
    this.opened = opened;
    cx.spawn(async () => this.focus.focus());
  }

  // Modal, so that a click beside it doesn't lose what the person wrote. The dialog closes itself when nothing changed.
  edit(edit) {
    openOverlay({ mod: "scheduled-tasks", kind: "dialog", modal: true, width: 580, props: { edit } });
  }

  editTask({ name, hash, text }) { this.edit({ name, hash, text }); }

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

  setSearching(searching, cx) {
    this.searching = searching;
    this.search.set_value("");
    if (searching) this.search.focus();
    else this.search.blur();
    cx.notify();
  }

  searchButton(t) {
    const on = this.searching;
    return Button.new("search-tasks").accessibility_label("Search").tooltip("Search").flex().size(26).flex_none().items_center()
      .justify_center().rounded(7).cursor_pointer().text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.setSearching(!on, cx)).child(icon("search", 14));
  }

  // Key is also the name of the icon and of the saved choice. Its first option is the default.
  choiceMenu(t, key, title, options) {
    const id = `${key}-tasks`, open = this.menu === id, keys = Object.keys(options);
    const chosen = choice(options, localStorage.getItem(key)), label = `${title}: ${options[chosen]}`;
    const trigger = h_flex().accessibility_label(label).tooltip(label).size(26).flex_none().items_center().justify_center().rounded(7)
      .cursor_pointer().text_color(chosen !== keys[0] ? t.accent : open ? t.foreground : t.muted).when(open, (el) => el.bg(t.selected))
      .focus((s) => s.bg(t.hover)).hover((s) => s.bg(t.hover)).child(ownIcon(key));
    const items = keys.map((option) => ({ key: option, label: options[option], checked: option === chosen }));
    return this.openMenu(t, id, trigger, items, {
      start: keys.indexOf(chosen), choose: (item, cx) => { localStorage.setItem(key, item.key); cx.notify(); },
    });
  }

  tools(t) {
    return [this.searchButton(t), this.choiceMenu(t, "filter", "Filter", FILTERS), this.choiceMenu(t, "sort", "Sort by", SORTS)];
  }

  nothingFound(t) {
    const clear = (_e, cx) => { localStorage.setItem("filter", "all"); this.setSearching(false, cx); };
    return v_flex().w_full().py(28).gap(10).items_center().text_size(12).text_color(t.dim).child("No tasks match")
      .child(button(t, "clear-search", "Clear search and filter", false, clear));
  }

  tabs(t) {
    return Tabs.new("scheduled-tabs").flex().flex_none().gap(2).children(Object.entries(TABS).map(([key, label]) => {
      const on = this.tab === key;
      return Tab.new(`scheduled-tab-${key}`).selected(on).flex().h(26).px(8).flex_none().items_center().rounded(7).text_size(12)
        .cursor_pointer().text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
        .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.tab = key; cx.notify(); }).child(label);
    }));
  }

  newMenu(t) {
    const compact = this.width > 0 && this.width < COMPACT, open = this.menu === "new-task";
    const trigger = h_flex().accessibility_label("New task").h(26).px(compact ? 6 : 8).gap(4).flex_none().items_center().rounded(7)
      .text_size(12).cursor_pointer().text_color(open ? t.foreground : t.muted).when(open, (el) => el.bg(t.selected))
      .when(compact, (el) => el.tooltip("New task")).focus((s) => s.bg(t.hover)).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .children(compact ? [icon("plus", 14)] : ["New task", icon("chevron-down", 12)]);
    return this.openMenu(t, "new-task", trigger, NEW, {
      choose: ({ key }, cx) => key === "claude" ? this.setUp(cx) : this.newManual(),
    });
  }

  newManual() { this.edit({ folder: newFolder() }); }

  setUp(cx) {
    this.setupError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        runSteps(await setupSteps(newFolder() ?? "", ""));
      } catch (e) {
        this.setupError = e.message ?? String(e);
        cx.notify();
      }
    });
  }

  // Not a Button, because text doesn't wrap in one.
  template(t, template) {
    const { name, title, about } = template;
    return h_flex().id(`template-${name}`).w_full().flex_none().p(8).gap(12).items_start().rounded(10).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click(() => this.edit(newTask(template, newFolder())))
      .child(h_flex().size(32).flex_none().items_center().justify_center().rounded(8).bg(t.raised).text_color(t.muted)
        .child(ownIcon(template.icon)))
      .child(v_flex().flex_1().min_w(0).gap(3).child(div().font_medium().child(title))
        .child(div().w_full().text_size(12).line_height("17px").text_color(t.muted).child(about))
        .child(div().text_size(11.5).text_color(t.dim).child(templateTime(template))));
  }

  // Two columns when the view is wide.
  grid(items) {
    if (this.width < WIDE) return items;
    const cell = (item) => div().flex_1().min_w(0).children(item ? [item] : []);
    return items.flatMap((item, i) => i % 2 ? []
      : [h_flex().w_full().flex_none().gap(12).items_start().child(cell(item)).child(cell(items[i + 1]))]);
  }

  templates(t) { return this.grid(TEMPLATES.map((template) => this.template(t, template))); }

  empty(t) {
    return [
      v_flex().w_full().flex_none().pt(28).pb(20).gap(12).items_center().child(icon("clock", 32).text_color(t.dim))
        .child("No scheduled tasks yet").child(button(t, "empty-new", "Set up manually", false, () => this.newManual())),
      div().w_full().h(1).flex_none().bg(t.border), ...this.templates(t),
    ];
  }

  task(t, task) {
    return v_flex().id(`task-block-${task.name}`).flex_none().gap(6).child(this.card(t, task)).children(this.question(t, task));
  }

  page(t, task) {
    const { name } = task;
    return taskPage(t, task, {
      width: this.width, menu: this.taskMenu(t, task, this.actionsOf(task)), question: this.question(t, task),
      actions: Object.fromEntries(this.actionsOf(task).map((action) => [action.command, action])),
      act: (action, cx) => this.act(cx, name, action), back: (_e, cx) => this.select(null, cx),
      edit: () => this.editTask(task),
      openRun: (past) => {
        const open = openRun(past, task, herdrNow());
        return open && { tooltip: open.tooltip, open: () => runSteps(open.steps) };
      },
    });
  }

  select(name, cx) {
    this.selected = name;
    this.asking = null;
    cx.notify();
  }

  // The menu lies over the card and not in it, and keeps its presses, so that they don't open the task.
  card(t, task) {
    const last = lastRun(task), prompt = task.details?.prompt;
    // Not a Button, because text doesn't wrap in one. The height cuts the prompt after two lines.
    const body = v_flex().id(`task-${task.name}`).w_full().px(12).py(10).gap(4).rounded(10).border_1().border_color(t.border)
      .bg(t.surface).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.select(task.name, cx))
      .child(h_flex().pr(28).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().font_medium().text_color(task.enabled ? t.foreground : t.muted).child(task.name))
        .when(Boolean(last), (el) => el.child(div().flex_none().text_size(11.5).text_color(t[last?.color]).child(last?.text ?? ""))))
      .when(Boolean(prompt), (el) => el.child(div().w_full().max_h(34).overflow_hidden().text_size(12).line_height("17px")
        .text_color(t.muted).child(prompt ?? "")))
      .child(div().w_full().truncate().text_size(11.5).text_color(t.dim)
        .child([nextRun(task), repeats(task)].filter(Boolean).join("  ·  ")))
      .children(problems(task).map(({ text, color }) => div().text_size(11.5).line_height("16px").text_color(t[color]).child(text)));
    const menu = this.taskMenu(t, task, cardActions(this.actionsOf(task)));
    return div().relative().w_full().flex_none().child(body)
      .child(div().absolute().top(6).right(8).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(menu));
  }

  actionsOf(task) {
    return menuActions(task, Boolean(this.openLast(task))).map((action) =>
      this.acting && action.command !== "open" ? { ...action, blocked: "Wait until the last change is done" } : action);
  }

  taskMenu(t, task, all) {
    const { name } = task, id = `task-menu-${name}`, open = this.menu === id;
    const items = all.map((action) => ({ ...action, key: action.command, danger: action.command === "delete" }));
    const trigger = h_flex().accessibility_label(`Actions of ${name}`).size(24).flex_none().items_center().justify_center().rounded(6)
      .cursor_pointer().text_color(open ? t.foreground : t.muted).when(open, (el) => el.bg(t.raised)).focus((s) => s.bg(t.raised))
      .hover((s) => s.bg(t.raised).text_color(t.foreground)).child(ownIcon("more"));
    return this.openMenu(t, id, trigger, items, {
      choose: (action, cx) => {
        this.asking = action.confirm ? { name, action } : null;
        if (action.confirm) cx.notify();
        else if (action.command === "open") runSteps(this.openLast(task));
        else if (action.command === "show") this.select(name, cx);
        else if (action.command === "edit") this.editTask(task);
        else this.act(cx, name, action);
      },
    });
  }

  // Only one menu is open at a time, so they share their state. Start is the item that the arrow keys begin on.
  openMenu(t, id, trigger, items, { start = 0, choose }) {
    const move = (at, cx) => { this.menuAt = at; this.menuScroll.scroll_to_item(at); cx.notify(); };
    return popupMenu(t, id, trigger, items, {
      open: this.menu === id, at: this.menuAt, move, focus: this.menuFocus, scroll: this.menuScroll, width: 170, anchor: "top_right",
      setOpen: (open, cx) => { this.menu = open ? id : null; if (open) move(start, cx); cx.notify(); }, choose,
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

  render(cx) {
    if (this.row) return sidebarRow();
    if (this.editor) return this.editor.render();
    if (visible() && (Date.now() - this.readAt > MINUTE || shared(SAVED) > this.readAt)) this.read(cx);
    this.takeKeyboard(cx);
    const t = theme(), all = this.tasks ?? [];
    const filter = choice(FILTERS, localStorage.getItem("filter")), sort = choice(SORTS, localStorage.getItem("sort"));
    if (filter === "project") this.findProject(cx);
    const shown = listed(all, { text: this.search.value(), filter, sort, checkouts: this.project.checkouts });
    const root = v_flex().id("scheduled-tasks").track_focus(this.focus).size_full().min_h(0).overflow_hidden()
      .text_color(t.foreground).text_size(13)
      .on_size_change((size, cx) => {
        const width = size.width / settings().zoom;
        if (width !== this.width) { this.width = width; cx.notify(); }
      });
    // Also when the filter hides it.
    const selected = all.find(({ name }) => name === this.selected);
    if (selected) return root.child(this.page(t, selected));
    // The empty view has the templates too, so it needs no tabs.
    const empty = this.tasks?.length === 0, listing = !empty && this.tab === "yours", tools = listing && all.length > 0;
    const content = empty ? this.empty(t) : !listing ? this.templates(t)
      : !this.tasks ? (this.error ? [] : [div().p(8).text_size(12).text_color(t.dim).child("Loading tasks…")])
        : shown.length ? this.grid(shown.map((task) => this.task(t, task))) : [this.nothingFound(t)];
    const errors = [this.setupError, this.error && `Cannot read the tasks: ${this.error}`].filter(Boolean);
    const escape = (cx) => { cx.stop_propagation(); this.setSearching(false, cx); };
    const searchField = div().w_full().pt(4).on_action("overlay.close", (_e, cx) => escape(cx))
      .on_key_down((e, cx) => { if (e.key === "escape") escape(cx); })
      .child(Input.new(this.search).w_full().h(30).px(10).rounded(8).bg(t.raised).text_size(13).text_color(t.foreground));
    const wide = this.width >= WIDE;
    // The bars and the list line up, and the list scrolls at the edge of the view.
    const column = () => v_flex().w_full().max_w(1020).mx_auto().px(wide ? 32 : 8);
    return root
      .child(column().flex_none().pt(wide ? 28 : 8).pb(2)
        .children(wide ? [div().pb(14).text_size(22).font_semibold().child("Scheduled tasks")] : [])
        .child(h_flex().w_full().gap(2).items_center().children(empty ? [] : [this.tabs(t)]).child(div().flex_1())
          .children(tools ? this.tools(t) : []).child(this.newMenu(t)))
        .children(tools && this.searching ? [searchField] : []))
      .child(div().id("scheduled-list").w_full().flex_1().min_h(0).overflow_y_scroll()
        .child(column().pt(4).pb(wide ? 28 : 8).gap(wide ? 12 : 8)
          .children(errors.map((text) => div().p(8).flex_none().text_size(12).line_height("17px").text_color(t.blocked).child(text)))
          .children(content)));
  }
}

function herdrNow() {
  return { layout: layout(), panes: panes(), spaces: spaces(), terminals: terminals() };
}

function newFolder() {
  return activeFolder({ panes: panes(), spaces: spaces() });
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
