// The dialog that edits a task or makes a new one. The script checks the text before it writes anything.

import { div } from "gpui-kit";
import { Button, h_flex, Input, InputState, Tab, Tabs, Textarea, TextareaState, v_flex } from "gpui-base";
import { closeOverlay, setShared, settings, theme } from "herdr";
import { NEW_TASK, PERMISSIONS, readFields, writeFields } from "../shared/task-file.js";
import { SAVED, changeTask } from "./script.js";

const HINTS = {
  name: "1 to 32 of a-z 0-9 - _",
  schedule: "daily 08:00, weekdays 08:00, mon,thu 08:00, hourly :15 or manual",
  permissions: "Claude's permission mode. Default is what your own Claude settings say.",
  deny: "Tools that the task can't use, with a comma between them. Edit and Write don't cover shell commands.",
  check: "A shell command. Claude starts only when it succeeds.",
  max_late: "A run that would start later than this is skipped, such as 30m or 3h. Empty is no limit.",
};
const MODES = [["", "Default"], ...PERMISSIONS.map((mode) => [mode, mode])];

export class TaskEditor {
  // Text is the task file, and hash belongs to it. A new task has none of them.
  constructor({ name = null, hash, text = NEW_TASK }, overlay) {
    const { prompt, permissions, ...fields } = readFields(text);
    Object.assign(this, { name, hash, text, overlay, permissions, saving: false, error: null });
    const input = (key, placeholder) => InputState.new({ value: fields[key], placeholder });
    this.newName = name === null ? InputState.new({ placeholder: "morning-brief" }) : null;
    this.inputs = {
      schedule: input("schedule", "weekdays 08:00"), folder: input("folder", "~/code/example"),
      deny: input("deny", "Edit, Write"), check: input("check", "test ! -e ~/.holiday"), max_late: input("max_late", "3h"),
    };
    this.prompt = TextareaState.new();
    this.prompt.set_auto_grow(6, 16);
    this.prompt.set_value(prompt);
    (this.newName ?? this.inputs.schedule).focus();
  }

  close() { closeOverlay(this.overlay); }

  // Stays open after an error, so that the text isn't lost.
  save(cx) {
    if (this.saving) return;
    this.saving = true;
    this.error = null;
    cx.notify();
    const fields = Object.fromEntries(Object.entries(this.inputs).map(([key, input]) => [key, input.value().trim()]));
    const text = writeFields(this.text, { ...fields, permissions: this.permissions, prompt: this.prompt.value() });
    cx.spawn(async (cx) => {
      try {
        if (this.newName) await changeTask("create", this.newName.value().trim(), text);
        else await changeTask("save", this.name, this.hash, text);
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

  // None is on for a wrong value, and Save then says so.
  modes(t) {
    return Tabs.new("editor-permissions").flex().self_start().p(2).gap(2).rounded(8).border_1().border_color(t.input).bg(t.background)
      .children(MODES.map(([mode, label]) => {
        const on = mode === this.permissions;
        return Tab.new(`editor-permissions-${label}`).selected(on).px(10).py(3).rounded(6).text_size(12).cursor_pointer()
          .text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
          .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => { this.permissions = mode; cx.notify(); }).child(label);
      }));
  }

  render() {
    const t = theme();
    const box = (el) => el.w_full().px(10).rounded(8).border_1().border_color(t.input).bg(t.background)
      .text_size(13).text_color(t.foreground);
    const field = (label, control, hint) => v_flex().gap(5).child(div().text_size(12).text_color(t.muted).child(label)).child(control)
      .when(Boolean(hint), (el) => el.child(div().text_size(11.5).line_height("16px").text_color(t.dim).child(hint ?? "")));
    const line = (label, key, input = this.inputs[key]) => field(label, box(Input.new(input)).h(32), HINTS[key]);
    // Only the fields scroll, so an error and the buttons always show.
    const room = Math.max(200, globalThis.window.viewport_size().height * 0.85 / settings().zoom - 110);
    return v_flex().id("task-editor").w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .child(div().px(20).pt(18).pb(4).text_size(16).font_semibold().truncate().child(this.newName ? "New task" : `Edit ${this.name}`))
      .child(div().id("task-editor-fields").w_full().max_h(room).overflow_y_scrollbar().child(v_flex().px(20).py(12).gap(14)
        .children(this.newName ? [line("Name", "name", this.newName)] : [])
        .child(line("Schedule", "schedule"))
        .child(line("Folder", "folder"))
        .child(field("Prompt", box(Textarea.new(this.prompt)).py(8).line_height("19px")))
        .child(field("Permissions", this.modes(t), HINTS.permissions))
        .child(line("Denied tools", "deny"))
        .child(line("Check", "check"))
        .child(line("Max late", "max_late"))))
      .child(h_flex().px(20).py(12).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).text_size(12).line_height("17px").text_color(this.error ? t.blocked : t.dim)
          .child(this.error ?? (this.newName ? "It starts paused." : "")))
        .child(button(t, "editor-cancel", "Cancel", false, () => this.close()))
        .child(button(t, "editor-save", this.saving ? "Saving…" : this.newName ? "Create" : "Save", true, (_e, cx) => this.save(cx))));
  }
}

function button(t, id, label, solid, click) {
  return Button.new(id).flex_none().px(12).py(5).rounded(7).border_1().border_color(solid ? t.solid : t.border)
    .bg(solid ? t.solid : t.raised).text_size(13).text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer()
    .hover((s) => solid ? s.opacity(0.88) : s.bg(t.hover)).on_click(click).child(label);
}
