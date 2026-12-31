// The row in the sidebar of the tasks layout, which opens the page. A block with the prop part: "row" shows it.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run, theme, window } from "herdr";
import { icon } from "../editor/controls.js";
import { rowStatus } from "./list.js";
import { PAGE, findNode, pageOpen } from "./shown.js";
import { Tasks } from "./tasks.js";

const NARROW = 160; // Under this width, Herdr's own sidebar shows only icons.

const visible = () => window()?.visible !== false && !findNode(layout(), "sidebar")?.hidden;

function openPage() {
  // Hidden in the layout file, because Herdr can refuse a layout that needs a missing mod.
  run("layout.show", { id: PAGE.block });
  run("layout.select", { stack: PAGE.stack, child: PAGE.child });
}

export class SidebarRow {
  constructor(cx) { this.tasks = new Tasks(cx, visible); }

  render(cx) {
    this.tasks.refresh(cx);
    const t = theme(), root = layout(), on = pageOpen(root), narrow = findNode(root, "sidebar")?.size?.px < NARROW;
    const status = this.tasks.error ? { text: "Can't read", color: "blocked" } : rowStatus(this.tasks.list ?? []);
    const label = ["Scheduled tasks", status?.text].filter(Boolean).join(": "), color = status?.color ?? null;
    const row = h_flex().id("scheduled-row").accessibility_label(label).h(30).gap(9).items_center().rounded(7).text_size(13)
      .cursor_pointer().text_color(t.foreground).when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(openPage);
    // Folded, the clock has the color of the status, because there is no room for its text.
    const content = narrow ? row.w(30).justify_center().tooltip(label).child(icon("clock", 15).text_color(t[color ?? "accent"]))
      : row.flex_1().min_w(0).px(8).child(icon("clock", 15).text_color(t.accent))
        .child(div().flex_1().min_w(0).truncate().font_medium().child("Scheduled"))
        .when(Boolean(status), (el) => el.child(div().flex_none().text_size(11.5).text_color(t[color ?? "dim"]).child(status?.text ?? "")));
    return v_flex().size_full().child(div().w_full().h(1).flex_none().bg(t.border))
      .child(h_flex().w_full().flex_1().items_center().px(narrow ? 0 : 8).when(narrow, (el) => el.justify_center()).child(content));
  }
}
