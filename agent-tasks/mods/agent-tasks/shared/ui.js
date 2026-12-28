// What the Tasks, Linear and PRs panels draw the same way.

import { div, svg } from "gpui-kit";
import { h_flex, Button, Input } from "gpui-base";
import { setShared, shared } from "herdr";
import { ago } from "./ago.js";
import { iconPath } from "./icons.js";
import { goToAgent } from "./navigate.js";

export const icon = (name, size) => svg(iconPath(name)).size(size).flex_none();

export function filterField(t, id, input) {
  return h_flex().id(id).h(28).px(9).gap(8).flex_1().min_w(0).items_center().rounded(7).bg(t.hover).text_color(t.dim)
    .on_key_down((e, cx) => {
      if (e.key !== "escape") return;
      input.set_value("");
      input.blur();
      cx.stop_propagation();
      cx.notify();
    })
    .child(icon("search", 13))
    .child(Input.new(input).flex_1().h_full().text_size(12.5).text_color(t.foreground));
}

// At is when the last answer came, if there was one.
export function refreshButton(t, id, tooltip, at) {
  const busy = shared("status.refreshing");
  return Button.new(id).accessibility_label(tooltip).tooltip(tooltip).flex().h(28).px(7).gap(5).flex_none().items_center().rounded(7)
    .text_size(11.5).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
    .on_click(() => { if (!busy) setShared("status.refresh", Date.now()); })
    .when(Boolean(at), (el) => el.child(ago(at)))
    .child(icon("refresh", 12).when(Boolean(busy), (el) => el.spin(900)));
}

// Unlike in Herdr's agents list, "Finished" is a chip too, because a dot says too little beside a progress bar.
export function agentChip(t, id, agent, tooltip = "Go to the agent") {
  const chip = Button.new(id).accessibility_label(tooltip).tooltip(tooltip)
    .flex().h(18).flex_none().items_center().rounded(5).cursor_pointer()
    .on_click((_e, cx) => { cx.stop_propagation(); goToAgent(agent.address); });
  if (agent.status === "working") return chip.px(3).hover((s) => s.bg(t.hover)).child(icon("spinner", 12).text_color(t.working).spin(900));
  const color = agent.status === "blocked" ? t.blocked : t.done;
  return chip.px(6).bg(color + "26").text_color(color).text_size(10.5).font_semibold().hover((s) => s.bg(color + "38"))
    .child(agent.status === "blocked" ? "Needs you" : "Finished");
}

// The shown tab has no click. Status is optional, and color is the status's. Give the tabs in the tab bar's order, so
// they stay in place from panel to panel.
export function workTabs(t, tabs) {
  return h_flex().flex_none().flex_wrap().px(8).pt(8).gap(2).children(tabs.map(({ panel, label, tooltip, click, status, color }) =>
    Button.new(`work-tab-${panel}`).flex().h(26).px(8).gap(6).flex_none().items_center().rounded(7).text_size(12)
      .text_color(click ? t.muted : t.foreground).when(!click, (el) => el.bg(t.selected))
      .when(Boolean(tooltip), (el) => el.tooltip(tooltip))
      .when(Boolean(click), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(click))
      .child(icon(panel, 12)).child(label)
      .when(Boolean(status), (el) => el.child(div().text_size(11.5).text_color(color).child(status)))));
}

// A button at the bottom of a panel's details, which shares the row's width with the others. Gray without a click.
export function detailButton(t, id, label, { tooltip, click, solid = false }) {
  const filled = solid && Boolean(click);
  return Button.new(id).disabled(!click).flex().h(32).px(8).flex_1().min_w(0).items_center().justify_center().rounded(8).text_size(12)
    .bg(filled ? t.solid : t.raised).text_color(!click ? t.dim : filled ? t.solid_foreground : t.foreground)
    .when(Boolean(tooltip), (el) => el.tooltip(tooltip))
    .when(Boolean(click), (el) => el.cursor_pointer().on_click(click))
    .when(Boolean(click) && !solid, (el) => el.hover((s) => s.bg(t.hover)))
    .child(div().min_w(0).truncate().child(label));
}

// Glyph is the name of an icon, and optional.
export function stateChip(color, text, glyph = null) {
  return h_flex().h(20).px(6).gap(4).flex_none().items_center().rounded(5).bg(color + "26").text_color(color)
    .text_size(10.5).font_semibold()
    .when(Boolean(glyph), (el) => el.child(icon(glyph, 11).when(glyph === "spinner", (el) => el.spin(900)))).child(text);
}

export function branchName(t, id, branch) {
  return h_flex().gap(5).items_center().text_size(11.5).text_color(t.dim).child(icon("git-branch", 11))
    .child(div().id(id).min_w(0).truncate().tooltip(branch).child(branch));
}
