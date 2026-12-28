// The Tasks panel: the agents' tasks (.agents/tasks/) in the shown repo, from all its worktrees.
// Started from cc-tasks in https://github.com/digitaltracer/herdr-plugins (MIT).

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { checking, exec, hc, notify, run, setShared, settings, shared, theme } from "herdr";
import { ago } from "../shared/ago.js";
import { FolderTasks } from "../shared/folder-tasks.js";
import { activeSpace, allAgents, canOpenTab, everyWhileVisible, location, redrawAges, visible } from "../shared/herdr.js";
import { issueByKey } from "../shared/issues.js";
import { goToAgent, openIssue, openPull, takePick } from "../shared/navigate.js";
import { wantsPr } from "../shared/pulls.js";
import { errorOf } from "../shared/shell.js";
import { startAgent } from "../shared/start-agent.js";
import { agentsOn, idleOn, startTab } from "../shared/task-agents.js";
import { parseSource, sourceKey } from "../shared/task-files.js";
import { agentChip, icon, refreshButton } from "../shared/ui.js";
import { changesArgs, diffTab, parseChanges, prAlert } from "./branch.js";
import { question } from "./question.js";
import { childToReveal } from "./reveal.js";
import { TRASH } from "./trash.js";

const POLL = 5000, CHANGES_POLL = 30_000;
const OPEN = 'open -a "Visual Studio Code" "$1" || open -t "$1" || xdg-open "$1"';
// The bar hides below this width (at zoom 1), so the title keeps its room.
const BAR_MIN_WIDTH = 320;
const NOTE = {
  decision: "Decision", deviation: "Deviation", assumption: "Assumption", note: "Note", undone: "Not done",
  question: "Question", risk: "Risk",
};

const stdout = (r) => { if (r.code !== 0) throw new Error(r.stderr); return r.stdout; };

const chevron = (open) => icon(open ? "chevron-down" : "chevron-right", 12);

// As the status view names pull requests.
const prKey = (task) => JSON.stringify([location().on, task.checkout, task.branch]);
const prFolder = (task) => shared("status.github")?.[prKey(task)]?.folder ?? null;
// A checkout can switch branches, and several repos can have the same branch, so the key has the branch and the repo.
const changesKey = (task) => JSON.stringify(["changes", location().on, task.checkout, task.branch, prFolder(task)]);

function agentsHere() {
  const { on } = location();
  return allAgents().filter((a) => a.on === on);
}

export default class Tasks {
  init(cx) {
    this.tasks = new FolderTasks("tasks", POLL, location, () => { this.wantIssues(); this.wantPrs(); });
    this.folds = new Map(); // By row: false when the person folded it, true when unfolded.
    this.branches = new Map(); // { at, running, value } by changesKey.
    this.waiting = []; // Addresses of agents.
    this.questions = new Map(); // By address. Not shared: Herdr saves that to a file, and a command can contain secrets.
    this.scroll = ScrollHandle.new();
    this.reveal = null; // A task's folder, until the list has scrolled to it.
    this.hovered = null;
    this.width = null;
    this.starting = false;
    redrawAges(cx, "tasks");
    // Polled: watchFolder can't watch other machines' folders.
    everyWhileVisible(cx, "tasks", POLL, (cx) => {
      this.tasks.read(cx);
      this.refreshBranches(cx);
      this.wantIssues();
      this.wantPrs();
      this.readQuestions(cx, this.waiting);
    });
  }

  // Runs on every poll, because an agent can ask its next question without working in between.
  readQuestions(cx, addresses) {
    for (const address of addresses) {
      cx.spawn(async (cx) => {
        const r = await hc(["read", address]).catch(() => null);
        const text = r?.code === 0 ? question(r.stdout) : null;
        if (!this.waiting.includes(address) || this.questions.get(address) === text) return;
        this.questions.set(address, text);
        cx.notify();
      });
    }
  }

  list() { return this.tasks.list() ?? []; }

  wantIssues() {
    if (!this.tasks.isRead() || !shared("status.linear")?.key) return;
    const { cwd, on } = location();
    const keys = this.list().map((x) => sourceKey(x.source)).filter(Boolean);
    const want = { at: JSON.stringify([on, cwd]), ids: [...new Set(keys)].slice(0, 100) };
    if (JSON.stringify(shared("status.linear.want")) !== JSON.stringify(want)) setShared("status.linear.want", want);
  }

  wantPrs() {
    if (!this.tasks.isRead()) return;
    const branches = this.list().filter(wantsPr);
    const want = [...new Set(branches.map(prKey))];
    if (JSON.stringify(shared("status.github.want")) !== JSON.stringify(want)) setShared("status.github.want", want);
  }

  issueOf(task) { return issueByKey(shared("status.linear"), sourceKey(task.source)); }

  startsOpen(task) { return task === this.list()[0] && task.status === "in-progress"; }
  isOpen(task) { return this.folds.get(`task-${task.dir}`) ?? this.startsOpen(task); }

  // Only for unfolded tasks, because git compares the whole checkout.
  refreshBranches(cx) {
    const { on } = location();
    if (checking()) return;
    for (const task of this.list().filter((x) => (x.onBranch || wantsPr(x)) && this.isOpen(x))) {
      const cwd = task.checkout, args = changesArgs(task, prFolder(task));
      this.readBranch(cx, changesKey(task), CHANGES_POLL, async () => parseChanges(stdout(await exec("sh", args, { cwd, on }))));
    }
  }

  readBranch(cx, id, every, read) {
    const last = this.branches.get(id);
    if (last && (last.running || Date.now() - last.at < every)) return;
    const next = { at: Date.now(), running: true, value: last?.value ?? null };
    this.branches.set(id, next);
    cx.spawn(async (cx) => {
      const value = await read().catch(() => null);
      next.running = false;
      if (this.branches.get(id) !== next || JSON.stringify(value) === JSON.stringify(next.value)) return;
      next.value = value;
      cx.notify();
    });
  }

  canStart(agent) { return (!agent || agent.status === "done") && canOpenTab(location().on); }

  // Null without the status view.
  refreshButton(t) {
    if (typeof shared("status.refreshing") !== "boolean") return null;
    const read = shared("status.github.at") ?? {};
    const times = this.list().map((x) => read[prKey(x)]).filter(Boolean);
    const at = times.length ? Math.min(...times) : null;
    return refreshButton(t, "tasks-refresh", "Read the pull requests again", at).h(24).px(6).rounded(6);
  }

  foldRow(t, key, open) {
    return h_flex().id(key).h(28).px(8).gap(7).flex_none().items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.folds.set(key, !open); cx.notify(); });
  }

  // The folder isn't in git, so it goes to the Trash instead of being deleted.
  remove(task, cx) {
    cx.spawn(async (cx) => {
      let error = null;
      try {
        const r = await exec("sh", ["-c", TRASH, "sh", task.dir]);
        if (r.code !== 0) error = errorOf(r);
      } catch (e) { error = String(e); }
      if (error) notify({ title: "Cannot move the task to the Trash", body: error, level: "error" });
      else this.tasks.drop(task.dir);
      cx.notify();
    });
  }

  // In a new tab, not in an idle agent: that one can still be full of other work.
  start(task, cx) {
    startAgent(this, cx, { space: activeSpace().id, on: location().on },
      (known, settings) => startTab(task, known, settings, this.issueOf(task)));
  }

  rowButton(t, id, label, glyph, click) {
    return div().id(id).p(2).flex_none().rounded(4).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(label)
      .on_click((_e, cx) => { cx.stop_propagation(); click(cx); }).child(glyph);
  }

  agentMark(t, task, agent) {
    return agentChip(t, h_flex().id(`agent-${task.dir}`).tooltip(this.questions.get(agent.address) ?? "Go to the agent"), agent);
  }

  // The buttons of the row under the pointer.
  rowActions(t, task, agent, idle) {
    const { dir } = task, done = task.status === "done", mine = (name) => svg(`mods/agent-tasks/icons/${name}.svg`).size(13);
    const start = task.status === "in-progress" ? "Continue with an agent" : "Start an agent";
    // Those on the files are only for this computer's.
    const local = !location().on;
    return [
      // Only without a mark, which goes to an agent too.
      !agent && idle && this.rowButton(t, `agent-${dir}`, "Go to the idle agent", icon("terminal", 13), () => goToAgent(idle.address)),
      !done && this.canStart(agent) && this.rowButton(t, `start-${dir}`, start, mine("play"), (cx) => this.start(task, cx)),
      local && this.rowButton(t, `open-${dir}`, "Open todo.md", icon("square-pen", 13),
        () => exec("sh", ["-c", OPEN, "sh", `${dir}/todo.md`])),
      local && done && this.rowButton(t, `remove-${dir}`, "Move to Trash", mine("trash"), (cx) => this.remove(task, cx)),
    ].filter(Boolean);
  }

  taskRow(t, task, key, open, agent, idle) {
    const done = task.status === "done", total = task.steps.length, finished = task.steps.filter((s) => s.state === "done").length;
    const hasBar = total > 0 && (this.width ?? Infinity) / settings().zoom >= BAR_MIN_WIDTH;
    return this.foldRow(t, key, open).h(30).tooltip(task.branch ?? "detached")
      .on_hover((over, cx) => {
        if (over) this.hovered = task.dir;
        else if (this.hovered === task.dir) this.hovered = null;
        cx.notify();
      })
      .child(chevron(open).text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_color(task.status === "in-progress" ? t.foreground : t.muted).child(task.title))
      .when(Boolean(agent), (el) => el.child(this.agentMark(t, task, agent)))
      .children(this.hovered === task.dir ? this.rowActions(t, task, agent, idle) : [])
      .when(hasBar, (el) => el.child(h_flex().w(44).h(4).flex_none().rounded(2).bg(t.selected)
        .child(div().h(4).w(44 * finished / total).rounded(2).bg(done ? t.ansi2 : t.working))))
      .child(div().flex_none().text_size(11.5).text_color(done ? t.ansi2 : t.dim).child(`${finished}/${total}`));
  }

  // The same marks as in the agents list.
  step(t, { text, state }) {
    const dot = div().size(7).rounded_full();
    const mark = state === "done" ? icon("check", 12).text_color(t.ansi2) : state === "now" ? dot.bg(t.working)
      : dot.border(1.5).border_color(t.idle ?? t.dim);
    return h_flex().px(8).py(4).gap(7).flex_none().items_start()
      .child(h_flex().w(14).h(18).flex_none().items_center().justify_center().text_color(t.dim).child(mark))
      .child(div().flex_1().min_w(0).line_height("18px")
        .text_color(state === "now" ? t.foreground : state === "done" ? t.dim : t.muted).child(text));
  }

  note(t, { kind, text }) {
    return h_flex().px(8).py(4).gap(8).flex_none().items_start().text_size(12.5).line_height("18px")
      .child(div().w(72).flex_none().text_color(kind === "question" ? t.blocked : t.dim).child(NOTE[kind]))
      .child(div().flex_1().min_w(0).text_color(t.muted).child(text));
  }

  branchLine(t, task, changes, pr) {
    const { commits, files, add, del } = changes ?? { commits: 0, files: 0, add: 0, del: 0 };
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const counts = [commits && count(commits, "commit"), files && count(files, "file")].filter(Boolean).join(" · ");
    const alert = prAlert(pr);
    return h_flex().px(8).h(24).gap(5).flex_none().items_center().text_size(11.5).text_color(t.dim)
      .child(icon("git-compare", 11))
      .when(Boolean(counts), (el) => el.child(div().id(`counts-${task.dir}`).min_w(0).truncate().tooltip(counts).child(counts)))
      .when(add > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`+${add}`)))
      .when(del > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`−${del}`)))
      .when(Boolean(pr), (el) => el.child(div().id(`pr-${task.dir}`).ml(4).flex_none().cursor_pointer()
        .text_color(alert ? t.ansi1 : t.accent)
        .tooltip(alert ?? "Show the pull request").on_click((_e, cx) => openPull(cx, pr.url)).child(`#${pr.number}`)))
      .when(files > 0 && canOpenTab(location().on), (el) => el.child(div().flex_1())
        .child(div().id(`diff-${task.dir}`).px(6).py(1).flex_none().rounded(4).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Show the branch's diff in a new tab")
          .on_click(() => run("tab.new", { space: activeSpace().id, ...diffTab(task, prFolder(task)) })).child("Review diff")));
  }

  // The issue, the branch and the last change.
  originLine(t, task) {
    const issue = this.issueOf(task), source = parseSource(task.source), url = source.url ?? issue?.url;
    return h_flex().px(8).py(3).gap(5).flex_none().items_center().text_size(11.5).text_color(t.dim)
      .when(Boolean(source.label), (el) => el.child(div().id(`source-${task.dir}`).max_w(140).flex_none().truncate().child(source.label)
        .when(Boolean(url), (el) => el.text_color(t.accent).cursor_pointer().hover((s) => s.text_color(t.foreground))
          .tooltip(issue?.title ?? url).on_click((_e, cx) => openIssue(cx, sourceKey(task.source), url)))))
      .child(icon("git-branch", 11)).child(div().min_w(0).truncate().child(task.branch ?? "detached"))
      .when(Boolean(task.updated), (el) => el.child(icon("clock", 11).ml(4)).child(div().flex_none().child(ago(task.updated))));
  }

  question(t, task, agent, text) {
    return div().id(`asks-${task.dir}`).mx(8).my(4).px(8).py(5).flex_none().rounded(6).cursor_pointer()
      .bg(t.blocked + "1a").text_size(12.5).line_height("18px").hover((s) => s.bg(t.blocked + "2b")).tooltip("Go to the agent")
      .on_click(() => goToAgent(agent.address)).child(text);
  }

  // Returns elements for children().
  notes(t, task) {
    if (!task.notes.length) return [];
    const key = `notes-${task.dir}`, open = this.folds.get(key) ?? this.startsOpen(task);
    return [this.foldRow(t, key, open).text_color(t.dim)
      .child(h_flex().w(14).flex_none().justify_center().child(chevron(open)))
      .child("Notes").child(div().text_size(11.5).child(String(task.notes.length))),
    ...(open ? task.notes.map((n) => this.note(t, n)) : [])];
  }

  taskBody(t, task, agent) {
    const asks = agent?.status === "blocked" ? this.questions.get(agent.address) : null;
    const changes = this.branches.get(changesKey(task))?.value, pr = shared("status.github")?.[prKey(task)];
    return v_flex().id(`body-${task.dir}`).ml(13).pl(6).mb(6).flex_none().border_l(1).border_color(t.border)
      .child(this.originLine(t, task))
      .when(Boolean(asks), (el) => el.child(this.question(t, task, agent, asks)))
      .when(Boolean(changes || pr), (el) => el.child(this.branchLine(t, task, changes, pr)))
      .when(Boolean(task.overview), (el) => el
        .child(div().px(8).py(4).text_size(12.5).line_height("18px").text_color(t.muted).child(task.overview)))
      .children(task.steps.map((s) => this.step(t, s)))
      .when(!task.steps.length, (el) => el.child(div().px(8).py(4).text_color(t.dim).child("No steps in todo.md")))
      .children(this.notes(t, task));
  }

  // Returns the row and, when it is open, the body.
  task(t, task, agent, idle) {
    const open = this.isOpen(task), row = this.taskRow(t, task, `task-${task.dir}`, open, agent, idle);
    return open ? [row, this.taskBody(t, task, agent)] : [row];
  }

  // A link can open the panel before the tasks are read.
  scrollToAsked() {
    if (!this.reveal || !this.tasks.isRead()) return;
    const child = childToReveal(this.list(), this.reveal, (x) => this.isOpen(x));
    this.reveal = null;
    if (child !== null) this.scroll.scroll_to_item(child);
  }

  render(cx) {
    takePick(cx, "tasks", (dir) => { this.folds.set(`task-${dir}`, true); this.reveal = dir; });
    this.tasks.follow(cx);
    if (visible("tasks")) this.refreshBranches(cx);
    this.scrollToAsked();
    const t = theme(), tasks = this.list(), refresh = this.refreshButton(t);
    const all = agentsHere(), marks = agentsOn(tasks, this.tasks.checkouts, all), idle = idleOn(tasks, all);
    this.waiting = [...marks.values()].filter((a) => a.status === "blocked").map((a) => a.address);
    for (const address of this.questions.keys()) if (!this.waiting.includes(address)) this.questions.delete(address);
    const unread = this.waiting.filter((a) => !this.questions.has(a));
    if (visible("tasks") && !checking() && unread.length) {
      for (const address of unread) this.questions.set(address, null);
      this.readQuestions(cx, unread);
    }

    return v_flex().id("agent-tasks").on_size_change(({ width }, cx) => { this.width = width; cx.notify(); })
      .size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().pl(14).pr(8).items_center().text_size(12.5).child(div().flex_1().font_medium().child("Tasks"))
        .when(Boolean(refresh), (el) => el.child(refresh)))
      .child(v_flex().id("task-list").flex_1().min_h(0).overflow_y_scroll().track_scroll(this.scroll).px(6).pb(6)
        .children(tasks.flatMap((x) => this.task(t, x, marks.get(x.dir), idle.get(x.dir))))
        .when(!tasks.length, (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.tasks.message()))));
  }
}
