// The page of one task: its path, its name with Run now and a switch, its past runs, and what it does.

import { div, svg } from "gpui-kit";
import { Button, Switch, h_flex, v_flex } from "gpui-base";
import { details, nextRun, pastRun, problems } from "../panel/text.js";

export const WIDE = 760; // From here on, the past runs and the settings are beside each other. The list has two columns.
const ROOMY = 480; // From here on, the buttons are beside the name.

const icon = (name, size) => svg(`mods/scheduled-tasks/icons/${name}.svg`).size(size).flex_none();

// Actions are the ones of the menu by their command, and act does one. Edit opens the dialog. Question is a list of elements.
// OpenRun returns { tooltip, open } for a past run, or null when there is nothing to open.
export function taskPage(t, task, { width, menu, question, actions, act, edit, back, openRun }) {
  const wide = width >= WIDE, side = width >= ROOMY ? 32 : 14;
  const path = h_flex().w_full().h(40).flex_none().px(side / 2).gap(8).items_center().border_b(1).border_color(t.border)
    .child(Button.new("task-back").flex_none().text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .focus((s) => s.text_color(t.foreground)).on_click(back).child("Scheduled tasks"))
    .child(div().flex_none().text_color(t.dim).child("/")).child(div().min_w(0).truncate().child(task.name)).child(menu);
  const history = pastRuns(t, task, openRun), settings = settingsList(t, task, actions.edit.blocked, edit);
  const columns = wide
    ? h_flex().w_full().gap(48).items_start().child(history.flex_1()).child(settings.w(width < 960 ? 280 : 350).flex_none())
    : v_flex().w_full().gap(24).child(history.w_full()).child(settings.w_full());
  // The past runs already show why the last one failed.
  const shownProblems = problems({ ...task, runs: [] });
  return v_flex().id("task-page").w_full().flex_1().min_h(0).child(path)
    .child(div().id(`task-page-${task.name}`).w_full().flex_1().min_h(0).overflow_y_scroll()
      .child(v_flex().w_full().max_w(1020).mx_auto().px(side).pt(20).pb(28).gap(18)
        .child(header(t, task, { roomy: width >= ROOMY, actions, act })).children(question)
        .children(shownProblems.map(({ text, color }) => div().w_full().text_size(12).line_height("17px").text_color(t[color]).child(text)))
        .child(div().w_full().h(1).flex_none().bg(t.border)).child(columns)));
}

function header(t, task, { roomy, actions, act }) {
  const { start, enable, disable } = actions, toggle = enable ?? disable, on = task.enabled;
  const startOff = Boolean(start.blocked), toggleOff = Boolean(toggle.blocked);
  const runNow = Button.new("task-run").disabled(startOff).flex().flex_none().items_center().gap(6).h(28).px(11).rounded(7).text_size(12.5)
    .bg(startOff ? t.raised : t.solid).text_color(startOff ? t.dim : t.solid_foreground)
    .when(startOff, (el) => el.tooltip(start.blocked ?? ""))
    .when(!startOff, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click((_e, cx) => act(start, cx)))
    .child(icon("play", 13)).child(start.label);
  const active = Switch.new("task-active").accessibility_label("Active").checked(on).disabled(toggleOff).w(32).h(18).p(2)
    .flex().flex_none().items_center().rounded_full().bg(on ? t.accent : t.input).when(on, (el) => el.justify_end())
    .when(toggleOff, (el) => el.opacity(0.5)).when(!toggleOff, (el) => el.cursor_pointer())
    .on_change((_on, cx) => act(toggle, cx))
    .child(div().size(14).rounded_full().bg(on ? t.accent_foreground : t.muted));
  const buttons = h_flex().flex_none().gap(10).items_center().child(runNow)
    .child(div().text_size(12.5).text_color(t.muted).child(on ? "Active" : "Paused"))
    // A switch has no tooltip of its own.
    .child(div().id("task-active-hint").flex_none().when(toggleOff, (el) => el.tooltip(toggle.blocked ?? "")).child(active));
  const title = v_flex().min_w(0).gap(6).child(div().w_full().text_size(roomy ? 22 : 18).font_semibold().truncate().child(task.name))
    .child(div().text_color(t.muted).child(nextRun(task)));
  return roomy ? h_flex().w_full().gap(16).items_start().child(title.flex_1()).child(buttons)
    : v_flex().w_full().gap(12).child(title.w_full()).child(buttons);
}

function pastRuns(t, task, openRun) {
  const none = v_flex().w_full().py(32).gap(12).items_center().text_color(t.muted)
    .child(icon("history", 26).text_color(t.dim)).child("No runs yet");
  const row = (past) => {
    const { time, status, color, duration, reason } = pastRun(past), opens = openRun(past);
    return v_flex().id(`run-${task.name}-${past.started}`).w_full().flex_none().px(8).py(6).gap(2).rounded(6).text_size(12.5)
      .when(Boolean(opens), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(opens?.tooltip ?? "")
        .on_click(() => opens.open()))
      .child(h_flex().gap(10).items_center().child(div().size(6).flex_none().rounded_full().bg(t[color]))
        .child(div().flex_1().min_w(0).truncate().child(time))
        .child(div().flex_none().text_color(t.dim).child(duration))
        .child(div().flex_none().text_color(t[color]).child(status)))
      .when(Boolean(reason), (el) => el.child(div().pl(16).text_size(11.5).line_height("16px").text_color(t.dim).child(reason ?? "")));
  };
  return v_flex().min_w(0).gap(8).child(div().font_medium().child("History"))
    // The rows start at the edge of the title, and only their background goes beyond it.
    .child(task.runs.length ? v_flex().mx(-8).children(task.runs.map(row)) : none);
}

// A click on one opens the edit dialog, or a tooltip says why it can't. The height cuts the instructions after two lines, but
// not for a paused task, so that the person sees all of what the switch turns on.
function settingsList(t, task, blocked, edit) {
  const key = ({ key }, cx) => {
    if (key !== "enter" && key !== "space") return;
    cx.stop_propagation();
    edit();
  };
  const row = ([title, text, hint], i) => {
    const cut = title === "Instructions" && task.enabled;
    // Not a Button, because text doesn't wrap in one.
    const setting = v_flex().id(`setting-${title}`).accessibility_label(`${title}, edit`).w_full().gap(6).px(10).py(9).rounded(8)
      .when(Boolean(blocked), (el) => el.tooltip(blocked ?? ""))
      .when(!blocked, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).tab_index(0).focus((s) => s.bg(t.hover))
        .on_key_down(key).on_click(() => edit()))
      .child(div().font_medium().child(title))
      .child(div().w_full().line_height("19px").text_color(t.muted).when(cut, (el) => el.max_h(38).overflow_hidden()).child(text))
      .when(Boolean(hint), (el) => el.child(div().w_full().text_size(12).line_height("17px").text_color(t.dim).child(hint ?? "")));
    return v_flex().w_full().flex_none().when(i > 0, (el) => el.child(div().mx(10).my(3).h(1).bg(t.border))).child(setting);
  };
  // The titles line up with the rest of the page, and only the background of a row goes beyond it.
  return v_flex().min_w(0).child(v_flex().mx(-10).mt(-9).children(details(task).map(row)));
}
