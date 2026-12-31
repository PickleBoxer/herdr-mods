// The dialog that edits a task or makes a new one. The script checks the text before it writes anything.

import { div } from "gpui-kit";
import { Button, h_flex, Input, InputState, ScrollHandle, Textarea, TextareaState, v_flex } from "gpui-base";
import { closeOverlay, home, panes, pickFolder, run, setShared, settings, spaces, theme } from "herdr";
import { spaceFolders } from "../panel/open.js";
import { NEW_TASK, readFields, writeFields } from "../shared/task-file.js";
import { button, icon, menu, textButton } from "./controls.js";
import {
  LATE, MAX_ROWS, MODELS, MODES, PICK_FOLDER, folderOptions, isAdvancedError, movedTo, shortPath, startRows, usesAdvanced, withValue,
} from "./options.js";
import { RENAMED, SAVED, changeTask, readSkills, setupSteps } from "./script.js";
import { matching, withSkill } from "./skill.js";
import { DAYS, REPEATS, TRIGGERS, readTrigger, toggleDay, triggerError, writeTrigger } from "./trigger.js";

export class TaskEditor {
  // Text is the task file, and hash belongs to it. A new task has no name and hash, but can
  // start with a folder, and with the text and suggested name of a template.
  constructor({ name = null, hash, text = NEW_TASK, folder, suggested = "" }, overlay, cx) {
    const { prompt, permissions, model, max_late: maxLate, schedule, folder: own, ...fields } = readFields(text);
    const { trigger, repeat, days, date, time, minute } = readTrigger(schedule);
    Object.assign(this, { name, hash, text, overlay, schedule });
    this.folder = folder ? shortPath(folder, home()) : own;
    Object.assign(this, { permissions, model, maxLate, trigger, repeat, days, saving: false, error: null });
    const input = (key, placeholder) => InputState.new({ value: fields[key], placeholder });
    this.isNew = name === null;
    this.nameInput = InputState.new({ value: name ?? suggested, placeholder: "morning-brief" });
    this.inputs = {
      deny: input("deny", "Edit, Write"), check: input("check", "test ! -e ~/.holiday"),
    };
    this.date = InputState.new({ value: date, placeholder: "2027-01-05" });
    this.time = InputState.new({ value: time, placeholder: "08:00" });
    this.minute = InputState.new({ value: minute, placeholder: "00" });
    this.menu = null; // The id of the open menu.
    this.menuAt = 0; // Its item that the arrow keys are on.
    this.menuFocus = cx.focus_handle();
    this.menuScroll = ScrollHandle.new();
    this.advanced = usesAdvanced({ ...fields, max_late: maxLate });
    this.picking = false; // True while the list of skills is open.
    this.skills = null; // Null until they are read.
    this.search = InputState.new({ placeholder: "Find a skill" });
    this.skillAt = 0; // The skill that the arrow keys are on.
    this.skillScroll = ScrollHandle.new();
    this.search.on("change", (_e, cx) => this.moveSkill(cx, 0));
    this.search.on("submit", (_e, cx) => {
      const skill = this.shownSkills()[this.skillAt];
      if (skill) this.pickSkill(cx, skill.name);
    });
    this.prompt = TextareaState.new({ placeholder: "Give instructions for how you want this task to go" });
    this.prompt.set_auto_grow(startRows(prompt), MAX_ROWS);
    this.prompt.set_value(prompt);
    // Save is off until something changes.
    for (const field of [this.nameInput, this.prompt, this.date, this.time, this.minute, ...Object.values(this.inputs)]) {
      field.on("change", (_e, cx) => cx.notify());
    }
    this.start = this.content();
    (this.isNew ? this.nameInput : this.prompt).focus();
  }

  close() { closeOverlay(this.overlay); }

  choices() {
    const { trigger, repeat, days } = this;
    return { trigger, repeat, days, date: this.date.value(), time: this.time.value(), minute: this.minute.value() };
  }

  // The text of the file with what the dialog shows. The same text when nothing changed.
  written() {
    const fields = Object.fromEntries(Object.entries(this.inputs).map(([key, input]) => [key, input.value().trim()]));
    return writeFields(this.text, {
      ...fields, folder: this.folder, schedule: writeTrigger(this.choices()), permissions: this.permissions,
      model: this.model, max_late: this.maxLate, prompt: this.prompt.value(),
    });
  }

  chosenName() { return this.nameInput.value().trim(); }

  changed() { return this.chosenName() !== this.name || this.written() !== this.text; }

  content() { return `${this.chosenName()}\n${this.written()}`; }

  // A press beside the dialog closes it only while there is nothing to lose. A menu lies outside it too, but is open then.
  pressOutside() {
    if (!this.menu && !this.saving && this.content() === this.start) this.close();
  }

  // Stays open after an error, so that the text isn't lost.
  save(cx) {
    if (this.saving) return;
    this.error = triggerError(this.choices(), this.schedule);
    this.saving = !this.error;
    cx.notify();
    if (this.error) return;
    const text = this.written();
    cx.spawn(async (cx) => {
      try {
        if (this.isNew) await changeTask("create", this.chosenName(), text);
        else await this.saveChanges(this.chosenName(), text);
        this.close();
      } catch (e) {
        this.error = e.message ?? String(e);
        if (isAdvancedError(this.error)) this.advanced = true;
        this.saving = false;
      }
      // Also after an error, because the file may have changed.
      setShared(SAVED, Date.now());
      cx.notify();
    });
  }

  // The new name counts from here on, also when the text is refused.
  async saveChanges(name, text) {
    if (name !== this.name) {
      await changeTask("rename", this.name, name);
      setShared(RENAMED, { from: this.name, to: name });
      this.name = name;
    }
    if (text !== this.text) await changeTask("save", name, this.hash, text);
  }

  chooseFolder(cx) {
    cx.spawn(async (cx) => {
      try {
        const folder = await pickFolder({ prompt: "Choose" });
        if (folder) this.folder = shortPath(folder, home());
      } catch (e) {
        this.error = e.message ?? String(e);
      }
      cx.notify();
    });
  }

  setUp(cx) {
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const steps = await setupSteps(this.folder, this.prompt.value());
        this.close();
        for (const [command, args] of steps) run(command, args);
      } catch (e) {
        this.error = e.message ?? String(e);
        cx.notify();
      }
    });
  }

  // Reads them each time, because they depend on the folder.
  openSkills(cx) {
    this.picking = true;
    this.skills = null;
    this.error = null;
    this.search.set_value("");
    this.skillAt = 0;
    this.search.focus();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        this.skills = await readSkills(this.folder);
      } catch (e) {
        this.error = e.message ?? String(e);
        this.picking = false;
      }
      cx.notify();
    });
  }

  closeSkills(cx) {
    this.picking = false;
    this.prompt.focus();
    cx.notify();
  }

  pickSkill(cx, name) {
    this.prompt.set_value(withSkill(this.prompt.value(), name));
    this.closeSkills(cx);
  }

  shownSkills() { return matching(this.skills ?? [], this.search.value()); }

  moveSkill(cx, at) {
    this.skillAt = at;
    this.skillScroll.scroll_to_item(at);
    cx.notify();
  }

  skillList(t) {
    const shown = this.shownSkills();
    // Home and End stay with the text in the search field.
    const searchKey = ({ key }, cx) => {
      const to = key === "up" || key === "down" ? movedTo(key, this.skillAt, shown.length) : null;
      if (to === null) return;
      cx.stop_propagation();
      this.moveSkill(cx, to);
    };
    const message = !this.skills ? "Loading skills…" : shown.length ? null : "No skills found";
    return v_flex().id("editor-skills").w_full().rounded(8).border_1().border_color(t.input).bg(t.background)
      .on_key_down(searchKey)
      .child(Input.new(this.search).w_full().h(32).px(10).text_size(13).text_color(t.foreground))
      .child(v_flex().id("editor-skill-list").track_scroll(this.skillScroll).w_full().max_h(180).overflow_y_scroll().p(4)
        .border_t(1).border_color(t.border)
        .when(Boolean(message), (el) => el.child(div().px(8).py(5).text_size(12).text_color(t.dim).child(message ?? "")))
        .children(shown.map(({ name, description }, i) => Button.new(`skill-${name}`).w_full().flex().flex_none().gap(10).items_center()
          .px(8).py(5).rounded(6).text_size(12).cursor_pointer().when(i === this.skillAt, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.pickSkill(cx, name))
          .child(div().flex_none().text_color(t.foreground).child(`/${name}`))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(description)))));
  }

  // Key is the property with its value.
  pickOne(t, key, options, { value = this[key], ...more } = {}) {
    const id = `editor-${key}`;
    const items = withValue(options, value);
    const move = (at, cx) => { this.menuAt = at; this.menuScroll.scroll_to_item(at); cx.notify(); };
    return menu(t, id, items, {
      value, open: this.menu === id, at: this.menuAt, move, focus: this.menuFocus, scroll: this.menuScroll,
      setOpen: (open, cx) => {
        this.menu = open ? id : null;
        if (open) move(Math.max(0, items.findIndex(([x]) => x === value)), cx);
        cx.notify();
      },
      pick: (value) => { this[key] = value; }, ...more,
    });
  }

  // The days come last, because they need a line of their own.
  triggerFields(t, line) {
    const scheduled = this.trigger === "schedule", hourly = this.repeat === "hourly";
    const day = (name) => {
      const on = this.days.includes(name);
      return Button.new(`editor-day-${name}`).accessibility_label(`${name}, ${on ? "on" : "off"}`).w(34).h(28).flex().flex_none()
        .items_center().justify_center().rounded(7).text_size(12).cursor_pointer()
        .bg(on ? t.solid : t.raised).text_color(on ? t.solid_foreground : t.muted).hover((s) => on ? s.opacity(0.88) : s.bg(t.hover))
        .on_click((_e, cx) => { this.days = toggleDay(this.days, name); cx.notify(); }).child(name[0].toUpperCase() + name.slice(1));
    };
    return h_flex().flex_1().min_w(0).flex_wrap().gap(8).items_center()
      .child(this.pickOne(t, "trigger", TRIGGERS, { glyph: "clock" }))
      .when(scheduled, (el) => el.child(this.pickOne(t, "repeat", REPEATS))
        .when(this.repeat === "once", (el) => el.child(div().w(100).flex_none().child(line(this.date))))
        .child(div().flex_none().text_color(t.muted).child(hourly ? "at minute" : "at"))
        .child(div().w(68).flex_none().child(line(hourly ? this.minute : this.time))))
      .when(scheduled && this.repeat === "days", (el) => el.child(h_flex().w_full().gap(4).children(DAYS.map(day))));
  }

  advancedSettings(t, line) {
    const setting = (title, hint, control) => h_flex().w_full().py(11).gap(20).items_center()
      .child(v_flex().flex_1().min_w(0).gap(2).child(div().font_medium().child(title))
        .child(div().text_size(12).line_height("17px").text_color(t.dim).child(hint)))
      .child(control);
    const wide = (key) => div().w(210).flex_none().child(line(this.inputs[key]));
    const fold = Button.new("editor-advanced").accessibility_label("Advanced settings").w_full().flex().py(4).items_center()
      .cursor_pointer()
      .on_click((_e, cx) => { this.advanced = !this.advanced; cx.notify(); })
      .child(div().flex_1().font_medium().child("Advanced settings"))
      .child(icon(this.advanced ? "chevron-down" : "chevron-right", 13).text_color(t.dim));
    return v_flex().w_full().child(fold).when(this.advanced, (el) => el
      .child(setting("Denied tools", "Tools that the task can't use. Edit and Write don't cover shell commands.", wide("deny")))
      .child(setting("Check first", "A shell command. Claude starts only when it succeeds.", wide("check"))
        .border_t(1).border_color(t.border))
      .child(setting("Skip when late", "A run that would start later than this is skipped.", this.pickOne(t, "maxLate", LATE))
        .border_t(1).border_color(t.border)));
  }

  render() {
    const t = theme();
    const box = (el) => el.w_full().px(11).rounded(8).bg(t.raised).text_size(13).text_color(t.foreground);
    const line = (input) => box(Input.new(input)).h(32);
    const label = (text) => div().font_medium().child(text);
    const row = (text, control) => h_flex().w_full().gap(8).items_start()
      .child(label(text).w(64).h(32).flex().flex_none().items_center()).child(control);
    // Only the fields scroll, so an error and the buttons always show.
    const room = Math.max(200, globalThis.window.viewport_size().height * 0.85 / settings().zoom - 120);
    const instructions = h_flex().items_center().child(label("Instructions").flex_1())
      .child(textButton(t, "editor-skill", this.picking ? "Close skills" : "Use a skill",
        (_e, cx) => this.picking ? this.closeSkills(cx) : this.openSkills(cx)));
    const folders = folderOptions(spaceFolders({ panes: panes(), spaces: spaces() }), this.folder, home());
    const folder = h_flex().flex_1().min_w(0).gap(10).items_center()
      .child(this.pickOne(t, "folder", folders, {
        glyph: "folder", value: this.folder || PICK_FOLDER,
        pick: (value, cx) => { if (value === PICK_FOLDER) this.chooseFolder(cx); else this.folder = value; },
      }))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(this.folder));
    const escape = (cx) => {
      cx.stop_propagation();
      if (this.menu) { this.menu = null; cx.notify(); }
      else if (this.picking) this.closeSkills(cx);
      else this.close();
    };
    return v_flex().id("task-editor").on_mouse_down_out(() => this.pressOutside())
      .w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .when(this.picking || Boolean(this.menu), (el) => el.on_action("overlay.close", (_e, cx) => escape(cx)))
      .on_key_down((e, cx) => { if (e.key === "escape") escape(cx); })
      .child(h_flex().pl(24).pr(18).pt(18).pb(6).gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(17).font_semibold().truncate()
          .child(this.isNew ? "New scheduled task" : `Edit ${this.name}`))
        .child(Button.new("editor-close").accessibility_label("Close").flex().flex_none().p(6).rounded(7).text_color(t.muted)
          .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => this.close()).child(icon("x", 15))))
      .child(div().id("task-editor-fields").w_full().max_h(room).overflow_y_scrollbar().child(v_flex().px(24).pt(6).pb(18).gap(16)
        .children(this.isNew ? [
          h_flex().child(textButton(t, "editor-setup", "Set up with Claude instead", (_e, cx) => this.setUp(cx)).underline()),
        ] : [])
        .child(v_flex().gap(6).child(label("Name")).child(line(this.nameInput)))
        .child(v_flex().gap(6).child(instructions).children(this.picking ? [this.skillList(t)] : [])
          .child(box(Textarea.new(this.prompt)).py(8).line_height("19px"))
          .child(h_flex().justify_between().child(this.pickOne(t, "permissions", MODES, { plain: true }))
            .child(this.pickOne(t, "model", MODELS, { plain: true }))))
        .child(row("Trigger", this.triggerFields(t, line)))
        .child(row("Folder", folder))
        .child(this.advancedSettings(t, line))
        .child(div().text_size(12).line_height("17px").text_color(t.dim)
          .child(`Runs on this Mac, also while Herdr's window is closed.${this.isNew ? " Starts paused." : ""}`))))
      .child(h_flex().px(24).py(14).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).text_size(12).line_height("17px").text_color(t.blocked).child(this.error ?? ""))
        .child(button(t, "editor-cancel", "Cancel", false, () => this.close()))
        .child(button(t, "editor-save", this.saving ? "Saving…" : this.isNew ? "Create" : "Save", true,
          (_e, cx) => this.save(cx), this.saving || (!this.isNew && !this.changed()))));
  }
}
