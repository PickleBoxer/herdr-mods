// What the Tasks, Linear and PRs panels draw the same way.

import { div, svg } from "gpui-kit";
import { h_flex, Button, Input } from "gpui-base";
import { run, setShared, shared } from "herdr";
import { ago } from "./ago.js";

export const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

// Looks like the command palette's field. Escape clears it and gives the keyboard back.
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

// When the last answer came, if there was one, and a button to have the status view read everything again now.
export function refreshButton(t, id, tooltip, at) {
  const busy = shared("status.refreshing");
  return h_flex().id(id).h(28).px(7).gap(5).flex_none().items_center().rounded(7).text_size(11.5).text_color(t.dim)
    .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tooltip)
    .on_click(() => { if (!busy) setShared("status.refresh", Date.now()); })
    .when(Boolean(at), (el) => el.child(ago(at)))
    .child(svg("mods/agent-tasks/icons/refresh.svg").size(12).when(Boolean(busy), (el) => el.spin(900)));
}

// Goes to the agent. Base is the element to draw it on, with its id and tooltip.
// As in Herdr's agents list, but "Finished" is a chip too: a dot says too little beside a progress bar.
export function agentChip(t, base, agent) {
  const chip = base.h(18).flex_none().items_center().rounded(5)
    .on_click((_e, cx) => { cx.stop_propagation(); run("agent.focus", { terminal: agent.address }); });
  if (agent.status === "working") return chip.px(3).hover((s) => s.bg(t.hover)).child(icon("spinner", 12).text_color(t.working).spin(900));
  const color = agent.status === "blocked" ? t.blocked : t.done;
  return chip.px(6).bg(color + "26").text_color(color).text_size(10.5).font_semibold().hover((s) => s.bg(color + "38"))
    .child(agent.status === "blocked" ? "Needs you" : "Finished");
}

// The tabs above the details in the Linear and PRs panels: the same work as a task, an issue and a pull request.
// Each is { panel, label, tooltip, click }, with the panel's icon from the tab bar, and optionally a status with its color.
// The shown one has no click. Always in the tab bar's order, so they stay in place from panel to panel.
export function workTabs(t, tabs) {
  return h_flex().flex_none().flex_wrap().px(8).pt(8).gap(2).children(tabs.map(({ panel, label, tooltip, click, status, color }) =>
    Button.new(`work-tab-${panel}`).flex().h(26).px(8).gap(6).flex_none().items_center().rounded(7).text_size(12)
      .text_color(click ? t.muted : t.foreground).when(!click, (el) => el.bg(t.selected))
      .when(Boolean(tooltip), (el) => el.tooltip(tooltip))
      .when(Boolean(click), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(click))
      .child(svg(`mods/agent-tasks/icons/${panel}.svg`).size(12).flex_none()).child(label)
      .when(Boolean(status), (el) => el.child(div().text_size(11.5).text_color(color).child(status)))));
}
