// The Linear panel: your open issues, and the details of the picked one.

import { div } from "gpui-kit";
import { v_flex, h_flex, Button, InputState } from "gpui-base";
import { shared, theme } from "herdr";
import { issueTask } from "../shared/create-task.js";
import { FolderTasks } from "../shared/folder-tasks.js";
import { allAgents, everyWhileVisible, redrawAges } from "../shared/herdr.js";
import { canStartIssue, createIssueTask, startIssue } from "../shared/issue-work.js";
import { stateColor } from "../shared/issues.js";
import { goToAgent, hasPanel, openPull, showPanel, takePick } from "../shared/navigate.js";
import { listed } from "../shared/pulls.js";
import { startLabel } from "../shared/task-agents.js";
import { agentChip, branchName, detailButton, filterField, icon, refreshButton, stateChip, workTabs } from "../shared/ui.js";
import { filtered, grouped, issueAgent, pullMark, shownIssue, taskAgents } from "./list.js";

const POLL = 10_000;
const PRIORITY = { 1: "Urgent", 2: "High", 3: "Medium", 4: "Low" };

export default class Linear {
  init(cx) {
    this.folds = new Map(); // By state: false when the person folded it, true when unfolded.
    this.picked = undefined; // An issue's UUID. Undefined shows the first issue's details, null none.
    this.starting = false;
    this.creating = false;
    this.tasks = new FolderTasks("linear", POLL, () => this.data());
    this.input = InputState.new({ placeholder: "Filter issues" });
    this.input.on("change", (_e, cx) => cx.notify());
    redrawAges(cx, "linear");
    everyWhileVisible(cx, "linear", POLL, (cx) => this.tasks.read(cx));
  }

  data() { return shared("status.linear"); }

  // Labels count on every machine, because an issue belongs to none. Tasks are on the machine of their folder.
  agentsOnIssues() {
    const all = allAgents(), on = this.data()?.on ?? null;
    const onTasks = taskAgents(this.tasks.list() ?? [], this.tasks.checkouts, all.filter((a) => a.on === on));
    return (issue) => issueAgent(issue, all, onTasks);
  }

  // Doesn't fold while the filter has text, because that shows every match.
  heading(t, { state, open, issues }) {
    const color = stateColor(issues[0]), dot = div().size(7).rounded_full(), folds = !this.input.value().trim();
    return h_flex().id(`linear-state-${state}`).h(28).mt(4).px(8).gap(7).flex_none().items_center().rounded(7).text_size(12)
      .when(folds, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { this.folds.set(state, !open); cx.notify(); }))
      .child(h_flex().w(14).flex_none().justify_center()
        .child(issues[0].type === "started" ? dot.bg(color) : dot.border(1.5).border_color(color)))
      .child(div().min_w(0).truncate().font_medium().child(state))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(String(issues.length)))
      .child(div().flex_1()).when(folds, (el) => el.child(icon(open ? "chevron-down" : "chevron-right", 12).text_color(t.dim)));
  }

  agentMark(t, issue, agent) {
    return agentChip(t, Button.new(`issue-agent-${issue.id}`).flex().cursor_pointer().tooltip("Go to the agent"), agent);
  }

  issue(t, issue, shown, pulls, agent) {
    const pull = pullMark(issue, pulls, this.data());
    return h_flex().id(`issue-${issue.id}`).h(30).px(8).gap(7).flex_none().items_center().rounded(7).cursor_pointer()
      .when(shown, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(issue.title)
      .on_click((_e, cx) => { this.picked = shown ? null : issue.uuid; cx.notify(); })
      .child(div().w(66).flex_none().truncate().text_size(11.5).text_color(t.dim).child(issue.id))
      .child(div().flex_1().min_w(0).truncate().child(issue.title))
      .when([1, 2].includes(issue.priority), (el) => el.child(div().flex_none().text_size(11.5)
        .when(issue.priority === 1, (el) => el.text_color(t.blocked)).child(PRIORITY[issue.priority])))
      .when(Boolean(pull), (el) => el.child(div().flex_none().text_size(11.5).text_color(t[pull.color]).child(pull.number)))
      .when(Boolean(agent) && agent.status !== "idle", (el) => el.child(this.agentMark(t, issue, agent)));
  }

  startButton(t, issue, task) {
    const tasks = this.tasks.list(), can = task ? canStartIssue() : Boolean(tasks);
    const tooltip = task ? (can ? "In a new tab, in the task's checkout" : "The focused terminal is on another machine than its space")
      : can ? "In .agents/tasks/ of the focused folder's repo" : "Focus a folder in a git repo first";
    const begin = (_e, cx) => task ? startIssue(this, cx, issue, task) : createIssueTask(this, cx, issue, this.tasks);
    return detailButton(t, "issue-start", task ? startLabel(task) : "Create task", { tooltip, click: can ? begin : null, solid: true });
  }

  detailTabs(t, issue, task) {
    const pull = pullMark(issue, listed(shared("status.pulls")), this.data());
    return workTabs(t, [
      task && hasPanel("tasks") && { panel: "tasks", label: "Task", tooltip: task.title, click: () => showPanel("tasks", task.dir) },
      { panel: "linear", label: issue.id },
      pull && { panel: "pulls", label: pull.number, tooltip: `Show ${pull.name}`, click: (_e, cx) => openPull(cx, pull.url),
        status: pull.text, color: t[pull.color] },
    ].filter(Boolean));
  }

  details(t, issue, agent) {
    const task = issueTask(issue, this.tasks.list() ?? []), start = this.startButton(t, issue, task);
    const priority = PRIORITY[issue.priority], priorityColor = t[{ 1: "blocked", 2: "foreground" }[issue.priority] ?? "muted"];
    return v_flex().id("issue-details").flex_none().border_t(1).border_color(t.border).child(this.detailTabs(t, issue, task))
      .child(v_flex().px(14).pt(10).pb(12).gap(10)
        .child(v_flex().gap(4)
          .child(div().line_height("18px").font_medium().child(issue.title))
          .when(Boolean(issue.branch), (el) => el.child(branchName(t, "issue-branch", issue.branch))))
        .child(h_flex().flex_wrap().gap(5).child(stateChip(stateColor(issue), issue.state))
          .when(Boolean(priority), (el) => el.child(stateChip(priorityColor, priority)))))
      .child(v_flex().p(10).gap(8).border_t(1).border_color(t.border)
        .child(h_flex().gap(8)
          .child(detailButton(t, "issue-open", "Open in Linear", { click: (_e, cx) => cx.open_url(issue.url) }))
          .child(!agent ? start : detailButton(t, "issue-agent", "Go to agent",
            { tooltip: `The agent on this issue: ${agent.status}`, click: () => goToAgent(agent.address) })))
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
    const text = this.input.value(), list = filtered(issues, text), groups = grouped(list, this.folds, text);
    const shown = shownIssue(groups, this.picked);
    const pulls = listed(shared("status.pulls")), agentOf = this.agentsOnIssues();
    const rows = (g) => g.issues.map((x) => this.issue(t, x, x === shown, pulls, agentOf(x)));
    const message = !data ? "Loading issues…" : !data.key ? "No LINEAR_API_KEY in this folder"
      : data.error ? null : !issues.length ? "No open issues assigned to you" : !list.length ? "No matching issues" : null;
    return v_flex().id("linear").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().flex_none().mx(8).mt(8).mb(2).gap(4).items_center()
        .child(filterField(t, "linear-filter", this.input)).child(refreshButton(t, "linear-refresh", "Read the issues again", data?.at)))
      .child(v_flex().id("issue-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6)
        .when(Boolean(data?.error), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.blocked)
          .child(`Cannot read Linear: ${data.error}`)))
        .when(Boolean(message), (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(message)))
        .children(groups.flatMap((g) => [this.heading(t, g), ...(g.open ? rows(g) : [])]))
        // Also without a match: the issue can be among those left out.
        .when(Boolean(data?.more), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.dim)
          .child(`You have more open issues. Only ${issues.length} are read, and the filter only searches those.`))))
      .when(Boolean(shown), (el) => el.child(this.details(t, shown, agentOf(shown))));
  }
}
