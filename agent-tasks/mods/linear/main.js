// The Linear panel: your open issues, by state. The status mod reads them (shared "status.linear").

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, knownAgents, notify, run, shared, spaces, theme } from "herdr";
import { byState, startTab } from "./issues.js";

const OPEN_URL = 'open "$1" || xdg-open "$1"';
const PRIORITY = { 1: ["Urgent", "blocked"], 2: ["High", "working"] };

export default class Linear extends View {
  init() {
    this.hovered = null;
    this.starting = false;
  }

  // A tab starts on its space's machine, so not when the panel follows a terminal on another one.
  canStart() { return spaces().some((s) => s.active && s.machine === shared("status.linear")?.on); }

  // In a new tab, in the focused folder: Linear doesn't know which repo an issue is about.
  start(issue, cx) {
    if (this.starting) return;
    this.starting = true;
    const space = spaces().find((s) => s.active), { cwd, on } = shared("status.linear");
    cx.spawn(async () => {
      try {
        const tab = startTab(issue, cwd, await knownAgents({ on }));
        if (tab) run("tab.new", { space: space.id, ...tab });
        else notify({ title: "Cannot start an agent", body: "No agent is installed on this machine", level: "error" });
      } catch (e) { notify({ title: "Cannot start an agent", body: String(e), level: "error" }); }
      this.starting = false;
    });
  }

  issue(t, issue) {
    const [priority, color] = PRIORITY[issue.priority] ?? [];
    return h_flex().id(`issue-${issue.id}`).h(30).px(8).gap(8).flex_none().items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(issue.title).on_click(() => exec("sh", ["-c", OPEN_URL, "sh", issue.url]))
      .on_hover((over, cx) => {
        if (over) this.hovered = issue.id;
        else if (this.hovered === issue.id) this.hovered = null;
        cx.notify();
      })
      .child(div().flex_none().text_size(11.5).text_color(t.accent).child(issue.id))
      .child(div().flex_1().min_w(0).truncate().child(issue.title))
      .when(this.hovered === issue.id && this.canStart(), (el) => el.child(div().id(`start-${issue.id}`).p(2).flex_none().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Start an agent in this folder")
        .on_click((_e, cx) => { cx.stop_propagation(); this.start(issue, cx); }).child(svg("mods/linear/play.svg").size(13))))
      .when(Boolean(priority), (el) => el.child(div().flex_none().text_size(11.5).text_color(t[color]).child(priority)));
  }

  render() {
    const t = theme(), data = shared("status.linear");
    const message = !data ? "Loading issues…" : !data.key ? "No LINEAR_API_KEY in this folder"
      : !data.issues.length && !data.error ? "No open issues assigned to you" : null;
    return v_flex().id("linear").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().px(14).items_center().text_size(12.5).child(div().font_medium().child("Linear")))
      .child(v_flex().id("issue-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6)
        .when(Boolean(data?.error), (el) => el.child(div().p(8).flex_none().text_size(12).text_color(t.blocked).child(`Cannot read Linear: ${data.error}`)))
        .when(Boolean(message), (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child(message)))
        .children(byState(data?.issues ?? []).flatMap(({ state, issues }) => [
          h_flex().px(8).pt(8).pb(3).gap(6).flex_none().text_size(11.5).text_color(t.dim)
            .child(state).child(String(issues.length)),
          ...issues.map((x) => this.issue(t, x))])));
  }
}
