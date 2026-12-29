// The dialog that edits a task. The script checks the text before it writes anything.

import { div } from "gpui-kit";
import { Button, h_flex, Input, InputState, Textarea, TextareaState, v_flex } from "gpui-base";
import { closeOverlay, setShared, theme } from "herdr";
import { readFields, writeFields } from "../shared/task-file.js";
import { SAVED, changeTask } from "./script.js";

const SCHEDULES = "daily 08:00, weekdays 08:00, mon,thu 08:00, hourly :15 or manual";

export class TaskEditor {
  // Text is the task file, and hash belongs to it.
  constructor({ name, hash, text }, overlay) {
    const { folder, schedule, prompt } = readFields(text);
    Object.assign(this, { name, hash, text, overlay, saving: false, error: null });
    this.folder = InputState.new({ value: folder, placeholder: "~/code/example" });
    this.schedule = InputState.new({ value: schedule, placeholder: "weekdays 08:00" });
    this.prompt = TextareaState.new();
    this.prompt.set_auto_grow(6, 16);
    this.prompt.set_value(prompt);
    this.schedule.focus();
  }

  close() { closeOverlay(this.overlay); }

  // Stays open after an error, so that the text isn't lost.
  save(cx) {
    if (this.saving) return;
    this.saving = true;
    this.error = null;
    cx.notify();
    const [folder, schedule] = [this.folder, this.schedule].map((field) => field.value().trim());
    const text = writeFields(this.text, { folder, schedule, prompt: this.prompt.value() });
    cx.spawn(async (cx) => {
      try {
        await changeTask("save", this.name, this.hash, text);
        this.close();
      } catch (e) {
        this.error = e.message ?? String(e);
        this.saving = false;
      }
      // Also after an error, because the file may have changed.
      setShared(SAVED, Date.now());
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const box = (el) => el.w_full().px(10).rounded(8).border_1().border_color(t.input).bg(t.background)
      .text_size(13).text_color(t.foreground);
    const field = (label, control, hint) => v_flex().gap(5).child(div().text_size(12).text_color(t.muted).child(label)).child(control)
      .when(Boolean(hint), (el) => el.child(div().text_size(11.5).line_height("16px").text_color(t.dim).child(hint ?? "")));
    return v_flex().id("task-editor").w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .child(div().px(20).pt(18).pb(4).text_size(16).font_semibold().truncate().child(`Edit ${this.name}`))
      .child(v_flex().px(20).py(12).gap(14)
        .child(field("Schedule", box(Input.new(this.schedule)).h(32), SCHEDULES))
        .child(field("Folder", box(Input.new(this.folder)).h(32)))
        .child(field("Prompt", box(Textarea.new(this.prompt)).py(8).line_height("19px"))))
      .child(h_flex().px(20).py(12).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).text_size(12).line_height("17px").text_color(t.blocked).child(this.error ?? ""))
        .child(button(t, "editor-cancel", "Cancel", false, () => this.close()))
        .child(button(t, "editor-save", this.saving ? "Saving…" : "Save", true, (_e, cx) => this.save(cx))));
  }
}

function button(t, id, label, solid, click) {
  return Button.new(id).flex_none().px(12).py(5).rounded(7).border_1().border_color(solid ? t.solid : t.border)
    .bg(solid ? t.solid : t.raised).text_size(13).text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer()
    .hover((s) => solid ? s.opacity(0.88) : s.bg(t.hover)).on_click(click).child(label);
}
