// The settings dialog: what the panels tell an agent they start. The panels share their prompts (shared
// "linear.prompts"), and the status mod saves the changes (shared "status.settings.update").

import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { closeOverlay, home, props, setShared, shared, theme } from "herdr";
import { changes } from "./prompts.js";

const PROMPTS = ["linear.prompts"];

export default class AgentSettings extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.saving = null; // The at of the update that status is writing.
    this.prompts = PROMPTS.flatMap((key) => shared(key) ?? []);
    const saved = shared("status.settings")?.prompts ?? {};
    this.fields = new Map(this.prompts.map(({ id, text }) => {
      const field = TextareaState.new({ rows: 5 });
      field.set_value(saved[id] ?? text);
      field.on("change", (_e, cx) => cx.notify());
      return [id, field];
    }));
  }

  close() { closeOverlay(props()?.overlay); }

  save(cx) {
    const texts = Object.fromEntries([...this.fields].map(([id, field]) => [id, field.value()]));
    const prompts = changes(this.prompts, shared("status.settings")?.prompts ?? {}, texts);
    if (!Object.keys(prompts).length) return this.close();
    this.saving = Date.now();
    setShared("status.settings.update", { at: this.saving, prompts });
    cx.notify();
  }

  prompt(t, { id, name, opening, text }) {
    const field = this.fields.get(id), typed = field.value().trim(), changed = Boolean(typed) && typed !== text;
    return v_flex().gap(6)
      .child(h_flex().h(20).items_center().child(div().flex_1().font_medium().child(name))
        .when(changed, (el) => el.child(div().id(`reset-${id}`).text_size(12).text_color(t.muted).cursor_pointer()
          .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { field.set_value(text); cx.notify(); }).child("Reset to default"))))
      .child(div().text_size(12).text_color(t.dim).child(`Always starts with: ${opening}`))
      .child(Textarea.new(field).h(120).px(10).py(8).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground));
  }

  render(cx) {
    const t = theme(), settings = shared("status.settings");
    if (this.saving && settings?.saved === this.saving) { this.saving = null; cx.spawn(async () => this.close()); }
    const problem = !settings ? "Settings aren't loaded. They need the status mod in this layout."
      : settings.error ? `Cannot use ${settings.file.replace(`${home()}/`, "~/")}: ${settings.error}`
      : !this.prompts.length ? "No prompts found. Open the Linear panel once, then try again." : null;
    const canSave = Boolean(settings) && this.prompts.length > 0;
    const button = (id, label, solid, click) => h_flex().id(id).h(32).px(14).items_center().rounded(8).text_size(12)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer().on_click(click).child(label);
    return v_flex().id("agent-settings").track_focus(this.handle).w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .child(v_flex().px(20).pt(18).pb(14).gap(4).border_b(1).border_color(t.border)
        .child(div().text_size(16).font_semibold().child("Agent settings"))
        .child(div().text_size(12).text_color(t.muted).child("What the panels tell an agent they start. {url} becomes the address.")))
      .child(v_flex().px(20).py(16).gap(18)
        .when(Boolean(problem), (el) => el.child(div().text_size(12).text_color(settings?.error ? t.blocked : t.dim).child(problem)))
        .children(this.prompts.map((x) => this.prompt(t, x))))
      .child(h_flex().px(20).py(12).gap(8).justify_end().border_t(1).border_color(t.border)
        .child(button("settings-cancel", "Cancel", false, () => this.close()))
        .when(canSave, (el) => el.child(button("settings-save", "Save", true, (_e, cx) => this.save(cx)))));
  }
}
