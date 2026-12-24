// The Tasks panel: the agents' tasks (.agents/tasks/) in the shown repo, from all its worktrees.
// Looks like Herdr's own sidebar. Started from cc-tasks in https://github.com/digitaltracer/herdr-plugins (MIT).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, agents, focused, checking, exec, hc, knownAgents, notify, openOverlay, run, setShared, settings, shared, terminals, theme, window, layout, props } from "herdr";
import { PROMPTS, agentsOn, fixesCi, namedTask, question, startTab } from "./agents.js";
import { CHANGES, diffTab, leadsBranch, parseChanges, wantsPr } from "./branch.js";
import { SCRIPT, TRASH, ago, byStatus, issueKeys, parseCheckouts, parseOutput, parseSource } from "./tasks.js";
import { shownIn } from "./visible.js";

const POLL = 5000, CHANGES_POLL = 30_000;
// VS Code when it's installed, else the default text editor (macOS) or app (Linux).
const OPEN = 'open -a "Visual Studio Code" "$1" || open -t "$1" || xdg-open "$1"';
const OPEN_URL = 'open "$1" || xdg-open "$1"';
// Below this width (at zoom 1) the row has no progress bar, so the title keeps its room.
const BAR_MIN_WIDTH = 320;
const NOTE = {
  decision: "Decision", assumption: "Assumption", note: "Note", undone: "Not done", question: "Question", risk: "Risk",
};

const stdout = (r) => { if (r.code !== 0) throw new Error(r.stderr); return r.stdout; };

const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();
const chevron = (open) => icon(open ? "chevron-down" : "chevron-right", 12);

// The focused pane's folder and machine, as in the changes mod.
function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());
// Tasks in one checkout share these. The branch is in the key because a checkout can switch branches.
const changesKey = (task) => JSON.stringify(["changes", location().on, task.checkout, task.branch]);
// As the status mod names pull requests.
const prKey = (task) => JSON.stringify([location().on, task.checkout, task.branch]);

// Agents on the shown machine, in any tab, with their folder and the task they name.
function agentsHere() {
  const { on } = location(), all = panes(), terms = new Map(terminals().map((x) => [x.address, x]));
  return agents().filter((a) => (a.address.includes("/") ? a.address.split("/")[0] : null) === on)
    .map((a) => ({ address: a.address, status: a.status, since: a.since, slug: namedTask(terms.get(a.address)),
      fixing: fixesCi(terms.get(a.address)),
      cwd: all.find((p) => p.pane === a.pane)?.cwd ?? null }));
}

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
    this.checkouts = [];
    this.output = null;
    this.message = "Loading tasks…";
    this.folds = new Map(); // What the person folded (false) or unfolded (true), by row.
    this.branches = new Map(); // { at, running, value } by changesKey. Kept when the focus moves.
    this.waiting = []; // The addresses of the waiting agents on the shown tasks.
    this.questions = new Map(); // What they ask, by address. Not shared: Herdr saves that to a file.
    this.hovered = null;
    this.width = null;
    this.readAt = 0;
    this.starting = false;
    if (checking()) return;
    // For the settings dialog, which can't import them. Setting a shared value redraws every mod, so only when it changed.
    if (JSON.stringify(shared("agent-tasks.prompts")) !== JSON.stringify(PROMPTS)) setShared("agent-tasks.prompts", PROMPTS);
    // Polled, not watched: worktrees come and go, and other machines' folders can't be watched.
    cx.timer.every(POLL, (cx) => { if (visible()) { this.refresh(cx); this.refreshBranches(cx); this.wantIssues(); this.wantPrs(); this.readQuestions(cx, this.waiting); } });
  }

  refresh(cx) {
    const at = key();
    if (this.reading === at || checking()) return;
    if (at !== this.shown) { this.shown = at; this.output = null; this.tasks = []; this.message = "Loading tasks…"; }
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
      if (output === this.output && note === this.message) {
        // Nothing new, but "5m ago" moves on.
        if (Date.now() - this.renderedAt >= 60_000) cx.notify();
        return;
      }
      this.output = output;
      this.message = note;
      this.tasks = byStatus(parseOutput(output));
      this.checkouts = parseCheckouts(output);
      this.wantIssues();
      this.wantPrs();
      cx.notify();
    });
  }

  // Again on every poll, because an agent can ask its next question without working in between.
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

  // Asks the status mod for the tasks' Linear issues. Without that mod or a Linear key, no states show.
  wantIssues() {
    if (this.shown !== key() || !shared("status.linear")?.key) return;
    const { cwd, on } = location();
    const want = { at: JSON.stringify([on, cwd]), ids: [...new Set(this.tasks.flatMap(issueKeys))].slice(0, 100) };
    if (JSON.stringify(shared("status.linear.want")) !== JSON.stringify(want)) setShared("status.linear.want", want);
  }

  // Asks the status mod for the pull requests of the tasks' branches. Without that mod or gh, none show.
  wantPrs() {
    if (this.shown !== key() || this.output === null) return;
    const branches = this.tasks.filter(wantsPr);
    const want = [...new Set(branches.map(prKey))];
    if (JSON.stringify(shared("status.github.want")) !== JSON.stringify(want)) setShared("status.github.want", want);
  }

  issueOf(task) {
    const { issues = [], named = [] } = shared("status.linear") ?? {}, all = [...named, ...issues];
    return issueKeys(task).map((id) => all.find((x) => x.id === id)).find(Boolean) ?? null;
  }

  // The first task in progress starts unfolded, with its notes.
  startsOpen(task) { return task === this.tasks[0] && task.status === "in-progress"; }
  isOpen(task) { return this.folds.get(`task-${task.dir}`) ?? this.startsOpen(task); }

  // Only for unfolded tasks, because git compares the whole checkout.
  refreshBranches(cx) {
    const { on } = location();
    if (checking() || this.shown !== key()) return;
    for (const task of this.tasks.filter((x) => this.isOpen(x))) {
      const cwd = task.checkout;
      this.readBranch(cx, changesKey(task), CHANGES_POLL, async () => parseChanges(stdout(await exec("sh", ["-c", CHANGES], { cwd, on }))));
    }
  }

  // Null when the read fails.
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

  // A tab starts on its space's machine, so not when the panel follows a terminal on another one.
  canOpenTab() { return spaces().some((s) => s.active && s.machine === location().on); }

  // Not while an agent works on the task or waits there.
  canStart(agent) { return (!agent || agent.status === "done") && this.canOpenTab(); }

  // How old the oldest pull request here is, and a button to read them and the Linear states again now. Only with
  // the status mod.
  refreshButton(t) {
    const busy = shared("status.refreshing"), read = shared("status.github.at") ?? {};
    if (typeof busy !== "boolean") return null;
    const times = this.tasks.map((x) => read[prKey(x)]).filter(Boolean);
    return h_flex().id("tasks-refresh").h(24).px(6).gap(5).flex_none().items_center().rounded(6).text_size(11.5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Read pull requests and Linear states again")
      .on_click(() => { if (!busy) setShared("status.refresh", Date.now()); })
      .when(times.length > 0, (el) => el.child(ago(Math.min(...times))))
      .child(svg("mods/status/icons/refresh.svg").size(12).when(busy, (el) => el.spin(900)));
  }

  // A 28 px row that folds what is below it.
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
        if (r.code !== 0) error = r.stderr.trim() || `exit code ${r.code}`;
      } catch (e) { error = String(e); }
      if (error) notify({ title: "Cannot move the task to the Trash", body: error, level: "error" });
      else this.tasks = this.tasks.filter((x) => x.dir !== task.dir);
      cx.notify();
    });
  }

  // In a new tab, not in an idle agent: that one can still be full of other work.
  start(task, cx, pr = null) {
    if (this.starting) return;
    this.starting = true;
    const space = spaces().find((s) => s.active), { on } = location();
    cx.spawn(async () => {
      try {
        const settings = shared("status.settings") ?? {}, tab = startTab(task, await knownAgents({ on }), pr, settings);
        if (!tab) notify({ title: "Cannot start an agent", body: "No agent is installed on this machine", level: "error" });
        else {
          const { text, ...args } = tab, start = { space: space.id, ...args };
          if (settings.editBeforeStart) openOverlay({ mod: "agent-settings", kind: "dialog", width: 600, props: { start, text } });
          else run("tab.new", start);
        }
      } catch (e) { notify({ title: "Cannot start an agent", body: String(e), level: "error" }); }
      this.starting = false;
    });
  }

  rowButton(t, id, label, glyph, click) {
    return div().id(id).p(2).flex_none().rounded(4).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(label)
      .on_click((_e, cx) => { cx.stop_propagation(); click(cx); }).child(glyph);
  }

  // As in Herdr's agents list, but "Finished" is a chip too: a dot says too little beside a progress bar.
  agentMark(t, task, agent) {
    const mark = h_flex().id(`agent-${task.dir}`).h(18).flex_none().items_center().rounded(5).tooltip(this.questions.get(agent.address) ?? "Go to the agent")
      .on_click((_e, cx) => { cx.stop_propagation(); run("agent.focus", { terminal: agent.address }); });
    if (agent.status === "working") return mark.px(3).hover((s) => s.bg(t.hover)).child(icon("spinner", 12).text_color(t.working).spin(900));
    const color = agent.status === "blocked" ? t.blocked : t.done;
    return mark.px(6).bg(color + "26").text_color(color).text_size(10.5).font_semibold().hover((s) => s.bg(color + "38"))
      .child(agent.status === "blocked" ? "Needs you" : "Finished");
  }

  // Failed checks on a folded row. A click unfolds the task, which has Fix CI.
  ciMark(t, task) {
    const pr = shared("status.github")?.[prKey(task)];
    if (pr?.state !== "failed" || !leadsBranch(this.tasks, task)) return null;
    return h_flex().id(`ci-${task.dir}`).h(18).px(6).flex_none().items_center().rounded(5).bg(t.ansi1 + "26").text_color(t.ansi1)
      .text_size(10.5).font_semibold().tooltip(`Checks failed on #${pr.number}`).child("CI failed");
  }

  taskRow(t, task, key, open, agent) {
    const ci = open ? null : this.ciMark(t, task);
    const hovered = this.hovered === task.dir, done = task.status === "done";
    const total = task.steps.length, finished = task.steps.filter((s) => s.state === "done").length;
    return this.foldRow(t, key, open).h(30).tooltip(task.branch ?? "detached")
      .on_hover((over, cx) => {
        if (over) this.hovered = task.dir;
        else if (this.hovered === task.dir) this.hovered = null;
        cx.notify();
      })
      .child(chevron(open).text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_color(task.status === "in-progress" ? t.foreground : t.muted).child(task.title))
      .when(Boolean(ci), (el) => el.child(ci))
      .when(Boolean(agent), (el) => el.child(this.agentMark(t, task, agent)))
      .when(hovered && !done && this.canStart(agent), (el) => el
        .child(this.rowButton(t, `start-${task.dir}`, "Start an agent", svg("mods/agent-tasks/icons/play.svg").size(13), (cx) => this.start(task, cx))))
      // These work on this computer's files, so only for tasks on this computer.
      .when(hovered && !location().on, (el) => el
        .child(this.rowButton(t, `open-${task.dir}`, "Open todo.md", icon("square-pen", 13), () => exec("sh", ["-c", OPEN, "sh", `${task.dir}/todo.md`])))
        .when(done, (el) => el.child(this.rowButton(t, `remove-${task.dir}`, "Move to Trash",
          svg("mods/agent-tasks/icons/trash.svg").size(13), (cx) => this.remove(task, cx)))))
      .when(total > 0 && (this.width ?? Infinity) / settings().zoom >= BAR_MIN_WIDTH, (el) => el.child(h_flex().w(44).h(4).flex_none().rounded(2).bg(t.selected)
        .child(div().h(4).w(44 * finished / total).rounded(2).bg(done ? t.ansi2 : t.working))))
      .child(div().flex_none().text_size(11.5).text_color(done ? t.ansi2 : t.dim).child(`${finished}/${total}`));
  }

  // The agents list's marks: a check, a filled dot, a ring.
  step(t, { text, state }) {
    const dot = div().size(7).rounded_full();
    return h_flex().px(8).py(4).gap(7).flex_none().items_start()
      .child(h_flex().w(14).h(18).flex_none().items_center().justify_center().text_color(t.dim)
        .child(state === "done" ? icon("check", 12).text_color(t.ansi2) : state === "now" ? dot.bg(t.working) : dot.border(1.5).border_color(t.idle ?? t.dim)))
      .child(div().flex_1().min_w(0).line_height("18px")
        .text_color(state === "now" ? t.foreground : state === "done" ? t.dim : t.muted).child(text));
  }

  note(t, { kind, text }) {
    return h_flex().px(8).py(4).gap(8).flex_none().items_start().text_size(12.5).line_height("18px")
      .child(div().w(72).flex_none().text_color(kind === "question" ? t.blocked : t.dim).child(NOTE[kind]))
      .child(div().flex_1().min_w(0).text_color(t.muted).child(text));
  }

  // What the branch changed since its base, and its pull request. The numbers are the branch's, so tasks in one checkout show the same.
  branchLine(t, task, changes, pr, agent) {
    const { commits, files, add, del } = changes ?? { commits: 0, files: 0, add: 0, del: 0 };
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const counts = [commits && count(commits, "commit"), files && count(files, "file")].filter(Boolean).join(" · ");
    const colors = { passed: t.ansi2, failed: t.ansi1, running: t.working };
    const fixable = pr?.state === "failed" && this.canStart(agent);
    return h_flex().px(8).h(24).gap(5).flex_none().items_center().text_size(11.5).text_color(t.dim)
      .child(icon("git-compare", 11))
      .when(Boolean(counts), (el) => el.child(div().id(`counts-${task.dir}`).min_w(0).truncate().tooltip(counts).child(counts)))
      .when(add > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`+${add}`)))
      .when(del > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`−${del}`)))
      .when(Boolean(pr), (el) => el.child(h_flex().id(`pr-${task.dir}`).ml(4).gap(4).flex_none().cursor_pointer().tooltip("Open the pull request")
        .on_click(() => exec("sh", ["-c", OPEN_URL, "sh", pr.url]))
        .child(div().text_color(t.accent).child(`#${pr.number}`))
        .when(Boolean(pr.state) && !fixable, (el) => el.child(div().text_color(colors[pr.state] ?? t.dim).child(pr.state)))))
      .when(fixable, (el) => el.child(div().id(`fix-${task.dir}`).px(5).py(1).flex_none().rounded(5).cursor_pointer()
        .bg(t.ansi1 + "26").text_color(t.ansi1).hover((s) => s.bg(t.ansi1 + "38")).tooltip("Checks failed. Start an agent to fix them")
        .on_click((_e, cx) => this.start(task, cx, pr)).child("Fix CI")))
      .when(files > 0 && this.canOpenTab(), (el) => el.child(div().flex_1())
        .child(div().id(`diff-${task.dir}`).px(6).py(1).flex_none().rounded(4).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Show the branch's diff in a new tab")
          .on_click(() => run("tab.new", { space: spaces().find((s) => s.active).id, ...diffTab(task) })).child("Review diff")));
  }

  task(t, task, agent) {
    const key = `task-${task.dir}`, notesKey = `notes-${task.dir}`;
    const open = this.isOpen(task), notesOpen = this.folds.get(notesKey) ?? this.startsOpen(task);
    const row = this.taskRow(t, task, key, open, agent);
    if (!open) return [row];
    const issue = this.issueOf(task), source = parseSource(task.source), label = source.label ?? issue?.id, url = source.url ?? issue?.url;
    const asks = agent?.status === "blocked" ? this.questions.get(agent.address) : null;
    const stateColor = { started: t.working, completed: t.ansi2 }[issue?.type] ?? t.dim;
    const changes = this.branches.get(changesKey(task))?.value, pr = shared("status.github")?.[prKey(task)];
    return [row, v_flex().id(`body-${task.dir}`).ml(13).pl(6).mb(6).flex_none().border_l(1).border_color(t.border)
      .child(h_flex().px(8).py(3).gap(5).flex_none().items_center().text_size(11.5).text_color(t.dim)
        .when(Boolean(label), (el) => el.child(div().id(`source-${task.dir}`).max_w(140).flex_none().truncate().child(label)
          .when(Boolean(url), (el) => el.text_color(t.accent).cursor_pointer().hover((s) => s.text_color(t.foreground)).tooltip(issue?.title ?? url)
            .on_click(() => exec("sh", ["-c", OPEN_URL, "sh", url])))))
        .when(Boolean(issue), (el) => el.child(div().id(`state-${task.dir}`).max_w(110).flex_none().truncate().text_color(stateColor)
          .tooltip(`${issue.state} in Linear`).child(issue.state)))
        .child(icon("git-branch", 11)).child(div().min_w(0).truncate().child(task.branch ?? "detached"))
        .when(Boolean(task.updated), (el) => el.child(icon("clock", 11).ml(4)).child(div().flex_none().child(ago(task.updated)))))
      .when(Boolean(asks), (el) => el.child(div().id(`asks-${task.dir}`).mx(8).my(4).px(8).py(5).flex_none().rounded(6).cursor_pointer()
        .bg(t.blocked + "1a").text_size(12.5).line_height("18px").hover((s) => s.bg(t.blocked + "2b")).tooltip("Go to the agent")
        .on_click(() => run("agent.focus", { terminal: agent.address })).child(asks)))
      .when(Boolean(changes || pr), (el) => el.child(this.branchLine(t, task, changes, pr, agent)))
      .when(Boolean(task.overview), (el) => el.child(div().px(8).py(4).text_size(12.5).line_height("18px").text_color(t.muted).child(task.overview)))
      .children(task.steps.map((s) => this.step(t, s)))
      .when(!task.steps.length, (el) => el.child(div().px(8).py(4).text_color(t.dim).child("No steps in todo.md")))
      .when(task.notes.length > 0, (el) => el.child(this.foldRow(t, notesKey, notesOpen).text_color(t.dim)
        .child(h_flex().w(14).flex_none().justify_center().child(chevron(notesOpen)))
        .child("Notes").child(div().text_size(11.5).child(String(task.notes.length)))))
      .when(notesOpen, (el) => el.children(task.notes.map((n) => this.note(t, n))))];
  }

  render(cx) {
    if (visible() && (key() !== this.shown || Date.now() - this.readAt > POLL)) this.refresh(cx);
    if (visible()) this.refreshBranches(cx);
    this.renderedAt = Date.now();
    const t = theme(), refresh = this.refreshButton(t);
    const marks = agentsOn(this.tasks, this.checkouts, agentsHere());
    this.waiting = [...marks.values()].filter((a) => a.status === "blocked").map((a) => a.address);
    for (const address of this.questions.keys()) if (!this.waiting.includes(address)) this.questions.delete(address);
    const unread = this.waiting.filter((a) => !this.questions.has(a));
    if (visible() && !checking() && unread.length) {
      for (const address of unread) this.questions.set(address, null);
      this.readQuestions(cx, unread);
    }

    return v_flex().id("agent-tasks").on_size_change(({ width }, cx) => { this.width = width; cx.notify(); }).size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().pl(14).pr(8).items_center().text_size(12.5).child(div().flex_1().font_medium().child("Tasks"))
        .when(Boolean(refresh), (el) => el.child(refresh)))
      .child(v_flex().id("task-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6)
        .children(this.tasks.flatMap((x) => this.task(t, x, marks.get(x.dir))))
        .when(!this.tasks.length, (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.message ?? "No tasks in this repo"))));
  }
}
