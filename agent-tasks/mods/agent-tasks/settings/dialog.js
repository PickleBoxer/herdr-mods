// The settings dialog: what the panels tell an agent and, under Advanced, which one they start and with which flags.

import { div } from "gpui-kit";
import { v_flex, h_flex, Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger, InputState, Input,
  TextareaState, Textarea } from "gpui-base";
import { checking, closeOverlay, knownAgents, props, setShared, settings as herdrSettings, shared, theme } from "herdr";
import { PROMPTS as PULLS } from "../shared/pull-jobs.js";
import { agentToStart } from "../shared/agent.js";
import { PROMPTS as TASKS } from "../shared/task-agents.js";
import { button, card, chevron, dot, dropdown, note, segmented, settingRow, shortPath, textButton, toggle } from "./controls.js";
import { exampleMessage } from "./example.js";
import { changes, flagChanges } from "./prompts.js";
import { StartMessage } from "./start.js";

const PROMPTS = [...TASKS, ...PULLS];

export default class AgentSettings {
  init(cx) {
    if (props()?.start) { this.message = new StartMessage(props()); return; }
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.saving = null; // The at of the update that status is writing.
    this.shown = null; // The id of the open prompt.
    this.full = false; // True while the open prompt shows the whole message.
    this.advanced = false;
    this.picking = false; // True while the list of agents is open.
    const { prompts: saved = {}, agent = null, flags = {}, editBeforeStart = false } = shared("status.settings") ?? {};
    this.agent = agent; // Null is automatic.
    this.editFirst = editBeforeStart;
    this.known = null; // Null until the agents are read.
    this.flags = new Map(); // Made here, because Herdr refuses new fields in render.
    const addFlags = (key) => {
      if (!this.flags.has(key)) this.flags.set(key, InputState.new({ value: flags[key] ?? "", placeholder: "None" }));
    };
    if (agent) addFlags(agent);
    if (!checking()) cx.spawn(async (cx) => {
      const known = await knownAgents().catch(() => []);
      for (const a of known) if (a.installed) addFlags(a.key);
      this.known = known;
      cx.notify();
    });
    this.fields = new Map(PROMPTS.map(({ id, text }) => {
      const field = TextareaState.new();
      field.set_auto_grow(4, 12);
      field.set_value(saved[id] ?? text);
      field.on("change", (_e, cx) => cx.notify());
      return [id, field];
    }));
  }

  close() { closeOverlay(props()?.overlay); }

  save(cx) {
    const texts = Object.fromEntries([...this.fields].map(([id, field]) => [id, field.value()]));
    const saved = shared("status.settings"), prompts = changes(PROMPTS, saved?.prompts ?? {}, texts);
    const flags = flagChanges(saved?.flags ?? {}, Object.fromEntries([...this.flags].map(([key, field]) => [key, field.value()])));
    const agent = this.agent !== (saved?.agent ?? null), editFirst = this.editFirst !== (saved?.editBeforeStart ?? false);
    if (!agent && !editFirst && !Object.keys({ ...prompts, ...flags }).length) return this.close();
    this.saving = Date.now();
    setShared("status.settings.update", { at: this.saving, prompts, flags, ...(agent && { agent: this.agent }),
      ...(editFirst && { editBeforeStart: this.editFirst }) });
    cx.notify();
  }

  isChanged({ id, text }) { const typed = this.fields.get(id).value().trim(); return Boolean(typed) && typed !== text; }

  promptRow(t, x) {
    const { id, name, text } = x, field = this.fields.get(id), open = this.shown === id;
    return div().w_full().child(AccordionItem.new().open(open)
      .header(AccordionHeader.new(AccordionTrigger.new(`settings-prompt-${id}`)
        .w_full().flex().items_start().gap(12).px(16).py(12).cursor_pointer()
        .on_change((on, cx) => { this.shown = on ? id : null; this.full = false; cx.notify(); })
        .child(v_flex().flex_1().min_w(0).gap(3)
          .child(h_flex().gap(8).items_center().child(div().text_size(13.5).child(name)).when(this.isChanged(x), (el) => el.child(dot(t))))
          .when(!open, (el) => el.child(note(t, field.value().trim() || text).max_h(34).overflow_hidden())))
        .child(div().pt(3).child(chevron(t, open)))))
      .panel(AccordionPanel.new().child(this.editor(t, x, field))));
  }

  editor(t, x, field) {
    const { id, opening, text } = x;
    const hint = [id !== "continueTask" && "{url} becomes the address of the pull request.", x.note].filter(Boolean).join(" ");
    const box = (el) => el.w_full().px(12).py(10).rounded(8).border_1().text_size(13).line_height("19px");
    const view = segmented(t, `settings-view-${id}`, [[false, "Edit"], [true, "Full message"]], this.full,
      (full, cx) => { this.full = full; cx.notify(); });
    const reset = () => textButton(t, `settings-reset-${id}`, "Reset to default", (_e, cx) => { field.set_value(text); cx.notify(); });
    return v_flex().px(16).pb(14).gap(8)
      .child(h_flex().gap(12).items_center().child(view).child(div().flex_1()).when(this.isChanged(x), (el) => el.child(reset())))
      .when(this.full, (el) => el
        .child(box(div()).border_color(t.border).bg(t.raised).text_color(t.muted).child(exampleMessage(id, field.value())))
        .child(note(t, `What the agent gets, for an example ${id === "continueTask" ? "task" : "pull request"}.`).text_color(t.dim)))
      .when(!this.full, (el) => el.child(note(t, `Always starts with: ${opening}`))
        .child(box(Textarea.new(field)).border_color(t.input).bg(t.background).text_color(t.foreground))
        .when(Boolean(hint), (el) => el.child(note(t, hint).text_color(t.dim))));
  }

  aboutAgent(name, started) {
    if (!this.known) return "Looking for agents…";
    if (!this.agent) return "Claude Code when it's installed, else the agent you start most.";
    if (started?.key === this.agent) return "Where it isn't installed, the automatic one starts.";
    return `${name} isn't installed on this computer, so ${started?.name ?? "nothing"} starts here.`;
  }

  // The saved agent shows even when it isn't installed here, because it can be on another machine.
  advancedSection(t) {
    const known = this.known ?? [], started = agentToStart(known, this.agent);
    const key = this.agent ?? started?.key, name = known.find((a) => a.key === key)?.name ?? key, flags = this.flags.get(key);
    const options = [[null, "Automatic"], ...known.filter((a) => a.installed || a.key === this.agent).map((a) => [a.key, a.name])];
    const agent = dropdown(t, "settings-agent", options, { value: this.agent, open: this.picking,
      setOpen: (open, cx) => { this.picking = open; cx.notify(); }, pick: (x) => { this.agent = x; } });
    const rows = [settingRow(t, "Agent", this.aboutAgent(name, started), agent)];
    if (flags) rows.push(settingRow(t, "Flags", `For ${name}, such as --model or a permission mode.`,
      Input.new(flags).w(200).h(32).px(10).rounded(7).border_1().border_color(t.input).bg(t.background)
        .text_size(13).text_color(t.foreground)));
    const summary = `${this.agent ? name : "Automatic"}, ${flags?.value().trim() || "no flags"}`;
    return Accordion.new("settings-advanced").w_full().child(AccordionItem.new().open(this.advanced)
      .header(AccordionHeader.new(AccordionTrigger.new("settings-advanced-trigger")
        .w_full().flex().items_center().gap(8).px(2).py(4).cursor_pointer()
        .on_change((open, cx) => { this.advanced = open; this.picking = false; if (open) this.shown = null; cx.notify(); })
        .child(chevron(t, this.advanced)).child(div().text_size(13).font_semibold().child("Advanced"))
        .when(!this.advanced, (el) => el.child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(summary)))))
      .panel(AccordionPanel.new().child(div().pt(8).child(card(t, rows)))));
  }

  render(cx) {
    if (this.message) return this.message.render();
    const t = theme(), settings = shared("status.settings");
    if (this.saving && settings?.saved === this.saving) { this.saving = null; cx.spawn(async () => this.close()); }
    const failed = this.saving && settings?.failed?.at === this.saving ? settings.failed.error : null;
    const problem = failed ? `Not saved. ${failed}` : !settings ? "Settings aren't loaded. They need the status view in this layout."
      : settings.error ? `Cannot use ${shortPath(settings.file)}: ${settings.error}` : null;
    const first = "Show the message before it's sent", stopPicking = (cx) => { this.picking = false; cx.stop_propagation(); cx.notify(); };
    // Only the settings scroll, so a problem and the buttons always show.
    const room = Math.max(200, globalThis.window.viewport_size().height * 0.85 / herdrSettings().zoom - 60);
    return v_flex().id("agent-settings").track_focus(this.handle).w_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .when(this.picking, (el) => el.on_action("overlay.close", (_e, cx) => stopPicking(cx)))
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.picking) return stopPicking(cx);
        cx.stop_propagation();
        this.close();
      })
      .child(div().id("settings-body").w_full().max_h(room).overflow_y_scrollbar().child(v_flex().px(24).py(20).gap(18)
        .child(div().text_size(16).font_semibold().child("Agent settings"))
        .child(v_flex().gap(8).child(div().px(2).text_size(13).font_semibold().child("What the agent is told"))
          .child(Accordion.new("settings-prompts").w_full().child(card(t, PROMPTS.map((x) => this.promptRow(t, x))))))
        .child(card(t, [settingRow(t, first, "You can edit it for that one start.",
          toggle(t, "settings-first", first, this.editFirst, (on, cx) => { this.editFirst = on; cx.notify(); }))]))
        .child(this.advancedSection(t))))
      .child(h_flex().px(24).py(12).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).text_size(12).text_color(failed || settings?.error ? t.blocked : t.dim).child(problem ?? ""))
        .child(button(t, "settings-cancel", "Cancel", false, () => this.close()))
        .when(Boolean(settings), (el) => el.child(button(t, "settings-save", "Save", true, (_e, cx) => this.save(cx)))));
  }
}
