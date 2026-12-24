// The settings dialog: what the panels tell an agent they start. The panels share their prompts (shared
// "linear.prompts" and others), and the status mod saves the changes (shared "status.settings.update").

import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { closeOverlay, home, props, setShared, shared, theme } from "herdr";
import { changes } from "./prompts.js";

const PROMPTS = ["agent-tasks.prompts", "linear.prompts", "pulls.prompts"];

export default class AgentSettings extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.saving = null; // The at of the update that status is writing.
    // Two panels have Fix CI, so each id once.
    this.prompts = [...new Map(PROMPTS.flatMap((key) => shared(key) ?? []).map((x) => [x.id, x])).values()];
    this.tab = this.prompts[0]?.id; // The prompt that shows. Edits in the others stay until Save or Cancel.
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

  isChanged({ id, text }) { const typed = this.fields.get(id).value().trim(); return Boolean(typed) && typed !== text; }

  // A dot marks the prompts that differ from their default.
  tabs(t) {
    return h_flex().gap(2).children(this.prompts.map((x) => h_flex().id(`settings-tab-${x.id}`).h(26).px(8).gap(5).flex_none().items_center()
      .rounded(7).text_size(12).cursor_pointer().text_color(this.tab === x.id ? t.foreground : t.muted)
      .when(this.tab === x.id, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.tab = x.id; cx.notify(); }).child(x.name)
      .when(this.isChanged(x), (el) => el.child(div().size(5).rounded(3).bg(t.accent)))));
  }

  prompt(t, x) {
    const { id, opening, note, text } = x, field = this.fields.get(id);
    return v_flex().gap(6)
      .child(h_flex().h(20).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(`Always starts with: ${opening}`))
        .when(this.isChanged(x), (el) => el.child(div().id(`reset-${id}`).flex_none().text_size(12).text_color(t.muted).cursor_pointer()
          .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { field.set_value(text); cx.notify(); }).child("Reset to default"))))
      .child(Textarea.new(field).h(190).px(10).py(8).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground))
      .when(Boolean(note), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.dim).child(note)));
  }

  render(cx) {
    const t = theme(), settings = shared("status.settings");
    if (this.saving && settings?.saved === this.saving) { this.saving = null; cx.spawn(async () => this.close()); }
    const problem = !settings ? "Settings aren't loaded. They need the status mod in this layout."
      : settings.error ? `Cannot use ${settings.file.replace(`${home()}/`, "~/")}: ${settings.error}`
      : !this.prompts.length ? "No prompts found. Open the Tasks panel once, then try again." : null;
    const canSave = Boolean(settings) && this.prompts.length > 0;
    const button = (id, label, solid, click) => h_flex().id(id).h(32).px(14).items_center().rounded(8).text_size(12)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer().on_click(click).child(label);
    return v_flex().id("agent-settings").track_focus(this.handle).w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .child(v_flex().px(20).pt(18).pb(14).gap(4).border_b(1).border_color(t.border)
        .child(div().text_size(16).font_semibold().child("Agent settings"))
        .child(div().text_size(12).text_color(t.muted).child("What the panels tell an agent they start. {url} becomes the address of the Linear issue or pull request.")))
      .child(v_flex().px(20).py(16).gap(12)
        .when(Boolean(problem), (el) => el.child(div().text_size(12).text_color(settings?.error ? t.blocked : t.dim).child(problem)))
        .when(this.prompts.length > 0, (el) => el.child(this.tabs(t)).child(this.prompt(t, this.prompts.find((x) => x.id === this.tab)))))
      .child(h_flex().px(20).py(12).gap(8).justify_end().border_t(1).border_color(t.border)
        .child(button("settings-cancel", "Cancel", false, () => this.close()))
        .when(canSave, (el) => el.child(button("settings-save", "Save", true, (_e, cx) => this.save(cx)))));
  }
}
