// The Linear panel: your open issues, and the details of the picked one. The status mod reads them (shared "status.linear").

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Button, InputState, Input } from "gpui-base";
import { agents, checking, exec, notify, run, setShared, shared, spaces, terminals, theme } from "herdr";
import { listed, status } from "../pulls/pulls.js";
import { ago } from "../shared/ago.js";
import { hasPanel, openPull, openUrl, showPanel, startAgent, takePick } from "../shared/herdr.js";
import { issuePull } from "../shared/issues.js";
import { startTab } from "../tasks/agents.js";
import { FolderTasks } from "../tasks/folder.js";
import { CREATE, issueTask, newTask } from "../tasks/tasks.js";
import { filtered, grouped, issueAgent, kindOf, shownIssue } from "./issues.js";

const POLL = 10_000;
const PRIORITY = { 1: "Urgent", 2: "High", 3: "Medium", 4: "Low" };
const COLOR = { active: "working", review: "accent", blocked: "muted" }; // Of the started kinds, from kindOf.
const icon = (name, size = 12) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

// On every machine, because an issue belongs to none.
function labelledAgents() {
  const terms = new Map(terminals().map((x) => [x.address, x]));
  return agents().map((a) => ({ address: a.address, status: a.status, since: a.since, issue: terms.get(a.address)?.labels?.issue }));
}

export default class Linear {
  init(cx) {
    this.folds = new Map(); // What the person folded (false) or unfolded (true), by state.
    this.picked = undefined; // An issue's UUID. Undefined shows the first issue's details, null none.
    this.starting = false;
    this.creating = false;
    this.tasks = new FolderTasks(() => this.data()); // In the focused folder, which the issues' key belongs to too.
    this.input = InputState.new({ placeholder: "Filter issues" });
    this.input.on("change", (_e, cx) => cx.notify());
    if (checking()) return;
    cx.timer.every(60_000, (cx) => cx.notify()); // "5m ago" moves on.
    cx.timer.every(POLL, (cx) => this.tasks.read(cx));
  }

  data() { return shared("status.linear"); }

  // A tab starts on its space's machine, so not when the panel follows a terminal on another one.
  canStart() { return spaces().some((s) => s.active && s.machine === this.data()?.on); }

  // In the focused folder's repo: Linear doesn't know which one an issue is about.
  create(issue, cx) {
    if (this.creating) return;
    this.creating = true;
    const { cwd, on } = this.data(), { slug, text } = newTask(issue);
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", CREATE, "sh", slug, text], { cwd, on }).catch((e) => ({ code: 1, stderr: String(e) }));
      this.creating = false;
      if (r.code !== 0) notify({ title: "Cannot create the task", level: "error",
        body: r.code === 4 ? `.agents/tasks/${slug} exists, but doesn't name ${issue.id}` : r.stderr.trim() || `exit code ${r.code}` });
      this.tasks.read(cx);
    });
  }

  // In a new tab, in the task's checkout.
  start(issue, task, cx) {
    startAgent(this, cx, { space: spaces().find((s) => s.active).id, on: this.data().on }, (known, settings) => startTab(task, known, settings, issue));
  }

  // Looks like the command palette's field. Escape clears it and gives the keyboard back.
  filter(t) {
    return h_flex().id("linear-filter").h(28).px(9).gap(8).flex_1().min_w(0).items_center().rounded(7).bg(t.hover).text_color(t.dim)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        this.input.set_value("");
        this.input.blur();
        cx.stop_propagation();
        cx.notify();
      })
      .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none())
      .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground));
  }

  // When Linear last answered, and a button to read it again now.
  refresh(t) {
    const at = this.data()?.at, busy = shared("status.refreshing");
    return h_flex().id("linear-refresh").h(28).px(7).gap(5).flex_none().items_center().rounded(7).text_size(11.5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Read the issues again")
      .on_click(() => { if (!busy) setShared("status.refresh", Date.now()); })
      .when(Boolean(at), (el) => el.child(ago(at)))
      .child(svg("mods/agent-tasks/icons/refresh.svg").size(12).when(Boolean(busy), (el) => el.spin(900)));
  }

  // Like a section of Herdr's agents list. Doesn't fold while the filter has text, because that shows every match.
  heading(t, { state, open, issues }) {
    const color = COLOR[kindOf(issues[0])], dot = div().size(7).rounded_full(), folds = !this.input.value().trim();
    return h_flex().id(`linear-state-${state}`).h(28).mt(4).px(8).gap(7).flex_none().items_center().rounded(7).text_size(12)
      .when(folds, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.folds.set(state, !open); cx.notify(); }))
      .child(h_flex().w(14).flex_none().justify_center().child(color ? dot.bg(t[color]) : dot.border(1.5).border_color(t.idle ?? t.dim)))
      .child(div().min_w(0).truncate().font_medium().child(state)).child(div().flex_none().text_size(11.5).text_color(t.dim).child(String(issues.length)))
      .child(div().flex_1()).when(folds, (el) => el.child(icon(open ? "chevron-down" : "chevron-right").text_color(t.dim)));
  }

  // As in the Tasks panel.
  agentMark(t, issue, agent) {
    const mark = Button.new(`issue-agent-${issue.id}`).flex().h(18).flex_none().items_center().rounded(5).cursor_pointer().tooltip("Go to the agent")
      .on_click((_e, cx) => { cx.stop_propagation(); run("agent.focus", { terminal: agent.address }); });
    if (agent.status === "working") return mark.px(3).hover((s) => s.bg(t.hover)).child(icon("spinner").text_color(t.working).spin(900));
    const color = agent.status === "blocked" ? t.blocked : t.done;
    return mark.px(6).bg(color + "26").text_color(color).text_size(10.5).font_semibold().hover((s) => s.bg(color + "38"))
      .child(agent.status === "blocked" ? "Needs you" : "Finished");
  }

  // The pull request's number has the color of its status in the PRs panel. Dim when that doesn't list it.
  issue(t, issue, shown, pulls, all) {
    const pull = issuePull(issue, pulls, this.data()), open = pulls.find((x) => x.url === pull?.url), agent = issueAgent(issue, all);
    return h_flex().id(`issue-${issue.id}`).h(30).px(8).gap(7).flex_none().items_center().rounded(7).cursor_pointer()
      .when(shown, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(issue.title)
      .on_click((_e, cx) => { this.picked = shown ? null : issue.uuid; cx.notify(); })
      .child(div().w(66).flex_none().truncate().text_size(11.5).text_color(t.dim).child(issue.id))
      .child(div().flex_1().min_w(0).truncate().child(issue.title))
      .when([1, 2].includes(issue.priority), (el) => el.child(div().flex_none().text_size(11.5)
        .when(issue.priority === 1, (el) => el.text_color(t.blocked)).child(PRIORITY[issue.priority])))
      .when(Boolean(pull), (el) => el.child(div().flex_none().text_size(11.5).text_color(t[open ? status(open)[1] : "dim"]).child(`#${pull.name.split("#")[1]}`)))
      .when(Boolean(agent) && agent.status !== "idle", (el) => el.child(this.agentMark(t, issue, agent)));
  }

  details(t, issue) {
    const agent = issueAgent(issue, labelledAgents()), tasks = this.tasks.list(), task = issueTask(issue, tasks ?? []);
    const pull = issuePull(issue, listed(shared("status.pulls")), this.data());
    const can = task ? this.canStart() : Boolean(tasks);
    const tip = task ? (can ? "In a new tab, in the task's checkout" : "The focused terminal is on another machine than its space")
      : can ? "In .agents/tasks/ of the focused folder's repo" : "Focus a folder in a git repo first";
    const start = h_flex().id("issue-start").h(32).flex_1().items_center().justify_center().rounded(8).text_size(12)
      .bg(can ? t.solid : t.raised).text_color(can ? t.solid_foreground : t.dim).tooltip(tip)
      .when(can, (el) => el.cursor_pointer().on_click((_e, cx) => task ? this.start(issue, task, cx) : this.create(issue, cx)))
      .child(task ? "Start agent" : "Create task");
    const field = (name, value, color = "muted") => h_flex().gap(8).items_start().text_size(12.5).line_height("18px")
      .child(div().w(64).flex_none().text_color(t.dim).child(name)).child(div().flex_1().min_w(0).text_color(t[color]).child(value));
    const link = (id, tooltip, click, name, value) => div().id(id).cursor_pointer().tooltip(tooltip).on_click(click).child(field(name, value, "accent"));
    return v_flex().id("issue-details").flex_none().border_t(1).border_color(t.border)
      .child(v_flex().px(14).py(12).gap(6)
        .child(div().text_size(11.5).text_color(t.accent).child(issue.id))
        .child(div().mb(4).font_medium().line_height("18px").child(issue.title))
        .child(field("State", issue.state)).child(field("Priority", PRIORITY[issue.priority] ?? "None"))
        .when(Boolean(issue.branch), (el) => el.child(field("Branch", issue.branch)))
        .when(Boolean(task), (el) => el.child(hasPanel("tasks") ? link("issue-task", "Show the task", () => showPanel("tasks", task.dir), "Task", task.title)
          : field("Task", task.title)))
        .when(Boolean(pull), (el) => el.child(link("issue-pull", "Show the pull request", () => openPull(pull.url), "PR", pull.name))))
      .child(v_flex().p(10).gap(8).border_t(1).border_color(t.border)
        .child(h_flex().gap(8)
          .child(h_flex().id("issue-open").h(32).px(14).flex_none().items_center().rounded(8).bg(t.raised).text_size(12).cursor_pointer()
            .hover((s) => s.bg(t.hover)).on_click(() => openUrl(issue.url)).child("Open in Linear"))
          .child(agent ? h_flex().id("issue-agent").h(32).flex_1().items_center().justify_center().rounded(8).bg(t.raised).text_size(12).cursor_pointer()
            .hover((s) => s.bg(t.hover)).tooltip(`The agent on this issue: ${agent.status}`)
            .on_click(() => run("agent.focus", { terminal: agent.address })).child("Go to agent") : start))
        // A second agent only when the first one doesn't work or wait.
        .when(Boolean(agent) && !["working", "blocked"].includes(agent.status), (el) => el.child(h_flex().child(start))));
  }

  render(cx) {
    this.tasks.follow(cx);
    takePick(cx, "linear", (uuid) => {
      const state = this.data()?.issues?.find((x) => x.uuid === uuid)?.state;
      if (state) this.folds.set(state, true);
      this.input.set_value("");
      this.picked = uuid;
    });
    const t = theme(), data = this.data(), issues = data?.issues ?? [];
    const text = this.input.value(), list = filtered(issues, text), groups = grouped(list, this.folds, text), shown = shownIssue(groups, this.picked);
    const pulls = listed(shared("status.pulls")), all = labelledAgents();
    const message = !data ? "Loading issues…" : !data.key ? "No LINEAR_API_KEY in this folder"
      : data.error ? null : !issues.length ? "No open issues assigned to you" : !list.length ? "No matching issues" : null;
    return v_flex().id("linear").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().flex_none().mx(8).mt(8).mb(2).gap(4).items_center().child(this.filter(t)).child(this.refresh(t)))
      .child(v_flex().id("issue-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6)
        .when(Boolean(data?.error), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.blocked).child(`Cannot read Linear: ${data.error}`)))
        .when(Boolean(message), (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(message)))
        .children(groups.flatMap((g) => [this.heading(t, g), ...(g.open ? g.issues.map((x) => this.issue(t, x, x === shown, pulls, all)) : [])]))
        // Also without a match: the issue can be among those left out.
        .when(Boolean(data?.more), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.dim)
          .child(`You have more open issues. Only ${issues.length} are read, and the filter only searches those.`))))
      .when(Boolean(shown), (el) => el.child(this.details(t, shown)));
  }
}
