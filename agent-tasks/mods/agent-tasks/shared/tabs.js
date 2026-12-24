// The tabs above the details in the Linear and PRs panels: the same work as a task, an issue and a pull request.

import { div, svg } from "gpui-kit";
import { h_flex, Button } from "gpui-base";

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
