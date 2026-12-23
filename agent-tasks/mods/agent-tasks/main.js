// The Tasks panel: the agents' tasks (.agents/tasks/) in the shown repo, from all its worktrees.
// Look based on cc-tasks from https://github.com/digitaltracer/herdr-plugins (MIT).

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, agents, focused, checking, exec, run, theme, window, layout, props } from "herdr";
import { SCRIPT, ago, parseOutput } from "./tasks.js";
import { shownIn } from "./visible.js";

const POLL = 5000;
// VS Code when it's installed, else the default text editor (macOS) or app (Linux).
const OPEN = 'open -a "Visual Studio Code" "$1" || open -t "$1" || xdg-open "$1"';
const STEP = { done: ["✓", "done"], now: ["◐", "working"], todo: ["○", "dim"] };
const NOTE = {
  decision: ["DECISION", "accent"], assumption: ["ASSUMPTION", "working"], note: ["NOTE", "muted"],
  undone: ["NOT DONE", "working"], question: ["QUESTION", "blocked"], risk: ["RISK", "blocked"],
};

// The focused pane's folder and machine, as in the changes mod.
function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());

// A copy can sit in the layout, in an overlay or in a pane. Hidden copies don't read.
function visible() {
  if (window()?.visible === false) return false;
  if (props()?.overlay) return true;
  const tab = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
  if (panes().some((p) => p.tab === tab && p.mod === "agent-tasks")) return true;
  return shownIn(layout(), "agent-tasks") ?? false;
}

export default class Tasks extends View {
  init(_props, cx) {
    this.tasks = [];
    this.output = null;
    this.note = "Loading tasks…";
    this.selected = null;
    this.all = false;
    this.readAt = 0;
    if (checking()) return;
    // Polled, not watched: worktrees come and go, and other machines' folders can't be watched.
    cx.timer.every(POLL, (cx) => { if (visible()) this.refresh(cx); });
  }

  refresh(cx) {
    const at = key();
    if (this.reading === at || checking()) return;
    if (at !== this.shown) { this.shown = at; this.output = null; this.tasks = []; this.note = "Loading tasks…"; }
    this.reading = at;
    this.readAt = Date.now();
    const { cwd, on } = location();
    cx.spawn(async (cx) => {
      let output = "", note = null;
      try {
        const r = cwd ? await exec("sh", ["-c", SCRIPT], { cwd, on }) : { code: 3 };
        if (r.code === 0) output = r.stdout;
        else note = r.code === 3 ? "Not in a git repo" : `Cannot read tasks: ${r.stderr}`;
      } catch (e) { note = `Cannot read tasks: ${e}`; }
      if (this.reading === at) this.reading = null;
      if (this.shown !== at) return;
      if (output === this.output && note === this.note) {
        // Nothing new, but "5m ago" moves on.
        if (Date.now() - this.renderedAt >= 60_000) cx.notify();
        return;
      }
      this.output = output;
      this.note = note;
      this.tasks = parseOutput(output);
      cx.notify();
    });
  }

  render(cx) {
    if (visible() && (key() !== this.shown || Date.now() - this.readAt > POLL)) this.refresh(cx);
    this.renderedAt = Date.now();
    const t = theme();
    const active = this.tasks.filter((x) => x.status === "in-progress");
    const rest = this.tasks.length - active.length;
    const list = this.all ? [...active, ...this.tasks.filter((x) => x.status !== "in-progress")] : active;
    const task = list.find((x) => x.dir === this.selected) ?? list[0] ?? null;

    const label = (text) => div().pb(2).text_size(11).font_medium().text_color(t.dim).child(text);
    const where = (x) => x.branch ?? "detached";
    const count = (x) => `${x.steps.filter((s) => s.state === "done").length}/${x.steps.length}`;

    const row = (x) => h_flex().id(`task-${x.dir}`).px(8).py(6).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(x === task ? t.selected : t.background).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.selected = x.dir; cx.notify(); })
      .child(div().size(8).flex_none().rounded(4).bg(x.status === "in-progress" ? t.working : x.status === "done" ? t.done : t.dim))
      .child(div().flex_1().min_w(0).truncate().child(x.title))
      .child(div().max_w(110).min_w(0).truncate().text_size(11).text_color(x.here ? t.accent : t.dim).child(where(x)))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(count(x)));

    const notes = (title, kinds) => {
      const items = task.notes.filter((n) => kinds.includes(n.kind));
      return items.length ? [v_flex().gap(5).child(label(title)).children(items.map((n, i) => h_flex().id(`${title}-${i}`).gap(8).items_start()
        .child(div().flex_none().mt(1).px(5).py(1).rounded(4).bg(t.raised).text_size(9.5).font_semibold().text_color(t[NOTE[n.kind][1]]).child(NOTE[n.kind][0]))
        .child(div().flex_1().min_w(0).child(n.text))))] : [];
    };

    // Agents in the shown tab that wait for an answer.
    const tab = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
    const waiting = agents().filter((a) => a.tab === tab && a.status === "blocked");
    const banner = (a) => h_flex().id(`waiting-${a.address}`).flex_none().mx(10).mb(8).px(10).py(7).gap(8).items_center().rounded(7).cursor_pointer()
      .bg(t.raised).border_1().border_color(t.blocked).hover((s) => s.bg(t.hover)).on_click(() => run("agent.focus", { terminal: a.address }))
      .child(div().flex_none().text_size(11).font_semibold().text_color(t.blocked).child("WAITING ON YOU"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(a.pane_name ?? a.title));

    const detail = () => [
      v_flex().gap(3)
        .child(h_flex().gap(8).items_start()
          .child(div().flex_1().min_w(0).text_size(15).font_semibold().child(task.title))
          // Opens an app on this computer, so only for tasks on this computer.
          .when(!location().on, (el) => el.child(div().id("open-todo").flex_none().px(8).py(3).rounded(5).cursor_pointer().text_size(11)
            .border_1().border_color(t.border).bg(t.raised).hover((s) => s.bg(t.hover))
            .on_click(() => exec("sh", ["-c", OPEN, "sh", `${task.dir}/todo.md`])).child("Open todo.md"))))
        .child(div().text_size(11).text_color(t.dim).child(`${task.slug} · ${where(task)} · ${task.status}${task.updated ? ` · updated ${ago(task.updated)}` : ""}`))
        .when(Boolean(task.source), (el) => el.child(div().text_size(11).text_color(t.accent).child(task.source))),
      ...(task.overview ? [v_flex().child(label("GOAL")).child(div().child(task.overview))] : []),
      v_flex().gap(4).child(label(`STEPS ${count(task)}`))
        .children(task.steps.map((s, n) => h_flex().id(`step-${n}`).gap(8).items_start()
          .child(div().w(14).flex_none().text_color(t[STEP[s.state][1]]).child(STEP[s.state][0]))
          .child(div().flex_1().min_w(0).text_color(s.state === "done" ? t.muted : t.foreground).child(s.text))))
        .when(!task.steps.length, (el) => el.child(div().text_color(t.dim).child("No steps in todo.md"))),
      ...notes("DECISIONS AND ASSUMPTIONS", ["decision", "assumption", "note"]),
      ...notes("NOT DONE OR OPEN", ["undone", "question", "risk"]),
    ];

    const empty = this.note ?? (rest ? "No task in progress" : "No tasks in this repo");
    return v_flex().id("agent-tasks").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(12.5)
      .child(h_flex().h(32).flex_none().px(14).gap(8).items_center()
        .child(div().font_medium().child("Tasks"))
        .child(div().flex_1())
        .when(rest > 0, (el) => el.child(div().id("toggle-all").px(6).py(2).rounded(5).cursor_pointer().text_size(11).text_color(t.muted)
          .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.all = !this.all; cx.notify(); })
          .child(this.all ? "In progress only" : `${rest} open or done`))))
      .children(waiting.map(banner))
      .when(list.length > 1, (el) => el.child(v_flex().id("task-list").flex_none().max_h(220).overflow_y_scroll().px(6).pb(6).gap(1)
        .border_b(1).border_color(t.border).children(list.map(row))))
      .child(v_flex().id("task-detail").flex_1().min_h(0).overflow_y_scroll().px(14).py(10).gap(14)
        .children(task ? detail() : [div().text_color(t.dim).child(empty)]));
  }
}
