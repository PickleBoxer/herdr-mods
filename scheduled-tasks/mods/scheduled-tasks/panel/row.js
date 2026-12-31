// The row in the sidebar of the tasks layout, which opens the page. A block with the prop part: "row" shows it.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, theme } from "herdr";
import { icon } from "../editor/controls.js";
import { PAGE, findNode, pageOpen } from "./shown.js";

const NARROW = 160; // Under this width, Herdr's own sidebar shows only icons.

function openPage() {
  // Hidden in the layout file, because Herdr can refuse a layout that needs a missing mod.
  run("layout.show", { id: PAGE.block });
  run("layout.select", { stack: PAGE.stack, child: PAGE.child });
}

export function sidebarRow() {
  const t = theme(), root = layout(), on = pageOpen(root), narrow = findNode(root, "sidebar")?.size?.px < NARROW;
  const row = h_flex().id("scheduled-row").accessibility_label("Scheduled tasks").h(28).gap(9).items_center().rounded(7).text_size(12.5)
    .cursor_pointer().text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
    .when(!on, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground))).on_click(openPage).child(icon("clock", 15));
  return h_flex().size_full().items_center().px(narrow ? 0 : 8).when(narrow, (el) => el.justify_center())
    .child(narrow ? row.w(28).justify_center().tooltip("Scheduled tasks")
      : row.flex_1().min_w(0).px(8).child(div().flex_1().min_w(0).truncate().child("Scheduled")));
}
