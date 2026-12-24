// The dialog before an agent starts, when the person wants to see its message first. A panel opens it with the props
// { start, text }: what openAgentTab takes, and the end of the message that can be edited.

import { div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { closeOverlay, home, notify, theme } from "herdr";
import { openAgentTab } from "../shared/herdr.js";
import { openingOf, withText } from "./message.js";

export class StartMessage {
  constructor({ start, text, overlay }) {
    Object.assign(this, { start, text, overlay });
    this.field = TextareaState.new({ rows: 8 });
    this.field.set_value(text);
    this.field.focus();
  }

  close() { closeOverlay(this.overlay); }

  // Closes last, because Herdr cancels the calls of a closed dialog, and the labels come after the tab. Stays open when
  // the tab can't open, so an edited message isn't lost.
  run(cx) {
    if (this.started) return;
    this.started = true;
    cx.spawn(async () => {
      try {
        await openAgentTab({ ...this.start, task: withText(this.start.task, this.text, this.field.value()) });
        this.close();
      } catch (e) {
        this.started = false;
        notify({ title: "Cannot start an agent", body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  render() {
    const t = theme(), { name, folder, argv, task } = this.start;
    const button = (id, label, solid, click) => h_flex().id(id).h(32).px(14).items_center().rounded(8).text_size(12)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer().on_click(click).child(label);
    return v_flex().id("agent-start").w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .child(v_flex().px(20).pt(18).pb(14).gap(4).border_b(1).border_color(t.border)
        .child(div().truncate().text_size(16).font_semibold().child(name))
        .child(div().truncate().text_size(12).text_color(t.muted).child(`${argv.join(" ")} in ${folder.replace(`${home()}/`, "~/")}`)))
      .child(v_flex().px(20).py(16).gap(8)
        .child(div().text_size(12).line_height("17px").text_color(t.dim).child(openingOf(task, this.text).trim()))
        .child(Textarea.new(this.field).h(190).px(10).py(8).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground)))
      .child(h_flex().px(20).py(12).gap(8).justify_end().border_t(1).border_color(t.border)
        .child(button("start-cancel", "Cancel", false, () => this.close()))
        .child(button("start-run", "Start agent", true, (_e, cx) => this.run(cx))));
  }
}
