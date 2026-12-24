// The Linear panel: your open issues, and the details of the picked one. The status mod reads them (shared "status.linear").

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, checking, run, setShared, shared, spaces, terminals, theme } from "herdr";
import { ago } from "../shared/ago.js";
import { openUrl, startAgent } from "../shared/herdr.js";
import { TABS, filtered, inTab, issueAgent, namedIssue, shownIssue, startTab } from "./issues.js";

const PRIORITY = { 1: "Urgent", 2: "High", 3: "Medium", 4: "Low" };

// On every machine, because an issue belongs to none.
function namedAgents() {
  const terms = new Map(terminals().map((x) => [x.address, x]));
  return agents().map((a) => ({ address: a.address, status: a.status, since: a.since, ...namedIssue(terms.get(a.address)) }));
}

export default class Linear {
  init(cx) {
    this.tab = "all";
    this.picked = undefined; // An issue's UUID. Undefined shows the first issue's details, null none.
    this.starting = false;
    this.input = InputState.new({ placeholder: "Filter issues" });
    this.input.on("change", (_e, cx) => cx.notify());
    if (checking()) return;
    cx.timer.every(60_000, (cx) => cx.notify()); // "5m ago" moves on.
  }

  data() { return shared("status.linear"); }

  // A tab starts on its space's machine, so not when the panel follows a terminal on another one.
  canStart() { return spaces().some((s) => s.active && s.machine === this.data()?.on); }

  // In a new tab, in the focused folder: Linear doesn't know which repo an issue is about.
  start(issue, cx) {
    const { cwd, on } = this.data();
    startAgent(this, cx, { space: spaces().find((s) => s.active).id, on }, (known, settings) => startTab(issue, cwd, known, settings));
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

  tabs(t, issues) {
    return h_flex().flex_none().px(8).py(6).gap(2).children(TABS.map(([id, label]) => h_flex().id(`linear-tab-${id}`).h(26).px(8).gap(5)
      .items_center().rounded(7).text_size(12).cursor_pointer().text_color(this.tab === id ? t.foreground : t.muted)
      .when(this.tab === id, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.tab = id; cx.notify(); })
      .child(label).child(div().text_size(11).text_color(t.dim).child(String(issues.filter((x) => inTab(x, id)).length)))));
  }

  issue(t, issue, shown) {
    const priority = PRIORITY[issue.priority];
    return v_flex().id(`issue-${issue.id}`).h(46).px(8).gap(2).flex_none().justify_center().rounded(7).cursor_pointer()
      .when(shown, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(issue.title)
      .on_click((_e, cx) => { this.picked = shown ? null : issue.uuid; cx.notify(); })
      .child(div().truncate().child(issue.title))
      .child(h_flex().gap(5).items_center().text_size(11.5).text_color(t.dim).child(issue.id).child("·")
        .child(div().min_w(0).truncate().when(issue.type === "started", (el) => el.text_color(t.working)).child(issue.state))
        .when(Boolean(priority), (el) => el.child("·")
          .child(div().flex_none().when(issue.priority === 1, (el) => el.text_color(t.blocked)).child(priority))));
  }

  details(t, issue) {
    const canStart = this.canStart(), agent = issueAgent(issue, namedAgents());
    const start = h_flex().id("issue-start").h(32).flex_1().items_center().justify_center().rounded(8).text_size(12)
      .bg(canStart ? t.solid : t.raised).text_color(canStart ? t.solid_foreground : t.dim)
      .tooltip(canStart ? "In a new tab, in the focused folder" : "The focused terminal is on another machine than its space")
      .when(canStart, (el) => el.cursor_pointer().on_click((_e, cx) => this.start(issue, cx))).child("Start agent");
    const field = (name, value) => h_flex().gap(8).items_start().text_size(12.5).line_height("18px")
      .child(div().w(64).flex_none().text_color(t.dim).child(name)).child(div().flex_1().min_w(0).text_color(t.muted).child(value));
    return v_flex().id("issue-details").flex_none().border_t(1).border_color(t.border)
      .child(v_flex().px(14).py(12).gap(6)
        .child(div().text_size(11.5).text_color(t.accent).child(issue.id))
        .child(div().mb(4).font_medium().line_height("18px").child(issue.title))
        .child(field("State", issue.state)).child(field("Priority", PRIORITY[issue.priority] ?? "None"))
        .when(Boolean(issue.branch), (el) => el.child(field("Branch", issue.branch))))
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

  render() {
    const t = theme(), data = this.data(), issues = data?.issues ?? [];
    const list = filtered(issues, this.tab, this.input.value()), shown = shownIssue(list, this.picked);
    const message = !data ? "Loading issues…" : !data.key ? "No LINEAR_API_KEY in this folder"
      : data.error ? null : !issues.length ? "No open issues assigned to you" : !list.length ? "No matching issues" : null;
    return v_flex().id("linear").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().flex_none().mx(8).mt(8).gap(4).items_center().child(this.filter(t)).child(this.refresh(t))).child(this.tabs(t, issues))
      .child(v_flex().id("issue-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6).gap(2)
        .when(Boolean(data?.error), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.blocked).child(`Cannot read Linear: ${data.error}`)))
        .when(Boolean(message), (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(message)))
        .children(list.map((x) => this.issue(t, x, x === shown)))
        // Also without a match: the issue can be among those left out.
        .when(Boolean(data?.more), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.dim)
          .child(`You have more open issues. Only ${issues.length} are read, and the filter only searches those.`))))
      .when(Boolean(shown), (el) => el.child(this.details(t, shown)));
  }
}
