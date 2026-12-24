// The settings dialog: which agent the panels start, with which flags, and what they tell it. The panels share their
// prompts (shared "linear.prompts" and others), and the status mod saves the changes (shared "status.settings.update").
// With the prop start it is the dialog in start.js instead.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { checking, closeOverlay, home, knownAgents, props, setShared, shared, theme } from "herdr";
import { changes, flagChanges, startedAgent } from "./prompts.js";
import { StartMessage } from "./start.js";

const PROMPTS = ["agent-tasks.prompts", "linear.prompts", "pulls.prompts"];

export default class AgentSettings extends View {
  init(_props, cx) {
    if (props()?.start) { this.message = new StartMessage(props()); return; }
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.saving = null; // The at of the update that status is writing.
    // Two panels have Fix CI, so each id once.
    this.prompts = [...new Map(PROMPTS.flatMap((key) => shared(key) ?? []).map((x) => [x.id, x])).values()];
    this.tab = this.prompts[0]?.id; // The prompt that shows. Edits in the others stay until Save or Cancel.
    const { prompts: saved = {}, agent = null, flags = {}, editBeforeStart = false } = shared("status.settings") ?? {};
    this.agent = agent; // Null is automatic.
    this.editFirst = editBeforeStart;
    this.known = null; // The agents on this computer. Null until they are read.
    this.flags = new Map(); // A field by agent. Made here, because Herdr refuses new fields in render.
    const addFlags = (key) => { if (!this.flags.has(key)) this.flags.set(key, InputState.new({ value: flags[key] ?? "", placeholder: "None" })); };
    if (agent) addFlags(agent);
    if (!checking()) cx.spawn(async (cx) => {
      const known = await knownAgents().catch(() => []);
      for (const a of known) if (a.installed) addFlags(a.key);
      this.known = known;
      cx.notify();
    });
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
    const saved = shared("status.settings"), prompts = changes(this.prompts, saved?.prompts ?? {}, texts);
    const flags = flagChanges(saved?.flags ?? {}, Object.fromEntries([...this.flags].map(([key, field]) => [key, field.value()])));
    const agent = this.agent !== (saved?.agent ?? null), editFirst = this.editFirst !== (saved?.editBeforeStart ?? false);
    if (!agent && !editFirst && !Object.keys({ ...prompts, ...flags }).length) return this.close();
    this.saving = Date.now();
    setShared("status.settings.update", { at: this.saving, prompts, flags, ...(agent && { agent: this.agent }),
      ...(editFirst && { editBeforeStart: this.editFirst }) });
    cx.notify();
  }

  // The installed agents, and the saved one when it isn't, because it can be on another machine.
  agents(t) {
    const known = this.known ?? [], started = startedAgent(known, this.agent), missing = Boolean(this.agent) && Boolean(this.known) && started?.key !== this.agent;
    const shown = known.filter((a) => a.installed || a.key === this.agent), key = this.agent ?? started?.key;
    const name = known.find((a) => a.key === key)?.name ?? key;
    const row = (label, control) => h_flex().gap(12).items_start().child(div().w(56).pt(5).flex_none().text_size(12).text_color(t.dim).child(label))
      .child(div().flex_1().min_w(0).child(control));
    const chip = (id, label, on, pick) => h_flex().id(`settings-${id}`).h(26).px(8).flex_none().items_center().rounded(7).text_size(12).cursor_pointer()
      .text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { pick(); cx.notify(); }).child(label);
    const agent = (id, label) => chip(`agent-${id ?? "auto"}`, label, this.agent === id, () => { this.agent = id; });
    const first = (on, label) => chip(`first-${on}`, label, this.editFirst === on, () => { this.editFirst = on; });
    return v_flex().gap(8)
      .child(row("Agent", v_flex().gap(4)
        .child(h_flex().gap(2).flex_wrap().child(agent(null, "Automatic")).children(shown.map((a) => agent(a.key, a.name))))
        .child(div().px(8).text_size(12).text_color(t.dim).child(!this.known ? "Looking for agents…" : missing ? `${name} isn't installed on this computer, so ${started?.name ?? "nothing"} starts here`
          : this.agent ? "Where it isn't installed, the automatic one starts" : "Claude Code when it's installed, else the agent you start most"))))
      .when(Boolean(key), (el) => el.child(row("Flags", Input.new(this.flags.get(key)).h(28).px(10).rounded(7).border_1().border_color(t.input).bg(t.background)
        .text_size(12.5).text_color(t.foreground))).child(div().pl(76).text_size(12).text_color(t.dim).child(`For ${name}, such as --model or a permission mode`)))
      .child(row("Start", h_flex().gap(2).child(first(false, "At once")).child(first(true, "Show the message first"))));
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
      .child(Textarea.new(field).h(150).px(10).py(8).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground))
      .when(id !== "continueTask", (el) => el.child(div().text_size(12).text_color(t.dim).child(`{url} becomes the address of the ${id === "startIssue" ? "issue" : "pull request"}.`)))
      .when(Boolean(note), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.dim).child(note)));
  }

  render(cx) {
    if (this.message) return this.message.render();
    const t = theme(), settings = shared("status.settings");
    if (this.saving && settings?.saved === this.saving) { this.saving = null; cx.spawn(async () => this.close()); }
    const failed = this.saving && settings?.failed?.at === this.saving ? settings.failed.error : null;
    const problem = failed ? `Not saved. ${failed}` : !settings ? "Settings aren't loaded. They need the status mod in this layout."
      : settings.error ? `Cannot use ${settings.file.replace(`${home()}/`, "~/")}: ${settings.error}`
      : !this.prompts.length ? "No prompts found. Open the Tasks panel once, then try again." : null;
    const canSave = Boolean(settings) && this.prompts.length > 0;
    const button = (id, label, solid, click) => h_flex().id(id).h(32).px(14).items_center().rounded(8).text_size(12)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer().on_click(click).child(label);
    return v_flex().id("agent-settings").track_focus(this.handle).w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .child(v_flex().px(20).pt(18).pb(14).gap(4).border_b(1).border_color(t.border)
        .child(div().text_size(16).font_semibold().child("Agent settings"))
        .child(div().text_size(12).text_color(t.muted).child("Which agent the panels start, and what they tell it.")))
      .child(v_flex().px(20).py(16).gap(12)
        .when(Boolean(problem), (el) => el.child(div().text_size(12).text_color(failed || settings?.error ? t.blocked : t.dim).child(problem)))
        .child(this.agents(t))
        .child(div().h(1).my(4).bg(t.border))
        .when(this.prompts.length > 0, (el) => el.child(this.tabs(t)).child(this.prompt(t, this.prompts.find((x) => x.id === this.tab)))))
      .child(h_flex().px(20).py(12).gap(8).justify_end().border_t(1).border_color(t.border)
        .child(button("settings-cancel", "Cancel", false, () => this.close()))
        .when(canSave, (el) => el.child(button("settings-save", "Save", true, (_e, cx) => this.save(cx)))));
  }
}
