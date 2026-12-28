// The look of Herdr's own Settings, on its native controls.

import { div } from "gpui-kit";
import { v_flex, h_flex, Button, Popup, Switch, Tab, Tabs } from "gpui-base";
import { home } from "herdr";
import { icon } from "../shared/ui.js";

export const shortPath = (path) => path.replace(`${home()}/`, "~/");

export const chevron = (t, open) => icon(open ? "chevron-down" : "chevron-right", 13).text_color(t.dim);

export const dot = (t) => div().size(6).flex_none().rounded(3).bg(t.accent);

export const note = (t, text) => div().text_size(12).line_height("17px").text_color(t.muted).child(text);

export function card(t, rows) {
  return v_flex().w_full().rounded(11).border_1().border_color(t.border).bg(t.surface)
    .children(rows.map((row, i) => i ? row.border_t(1).border_color(t.border) : row));
}

// What a setting is on the left, and its control on the right.
export function settingRow(t, title, about, control) {
  return h_flex().w_full().min_h(52).px(16).py(12).gap(12).items_center()
    .child(v_flex().flex_1().min_w(0).gap(3).child(div().text_size(13.5).child(title)).child(note(t, about)))
    .child(div().flex_none().child(control));
}

export function toggle(t, id, label, on, change) {
  return Switch.new(id).checked(on).accessibility_label(label).on_change(change).w(36).h(20).p(2).flex().rounded(10).cursor_pointer()
    .bg(on ? t.accent : t.hover).when(on, (el) => el.justify_end())
    .child(div().size(16).rounded(8).bg(on ? t.accent_foreground : t.muted));
}

export function button(t, id, label, solid, click) {
  return Button.new(id).px(12).py(5).rounded(7).border_1().border_color(solid ? t.solid : t.border).bg(solid ? t.solid : t.raised)
    .text_size(13).text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer()
    .hover((s) => solid ? s.opacity(0.88) : s.bg(t.hover)).on_click(click).child(label);
}

export function textButton(t, id, label, click) {
  return Button.new(id).flex_none().text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
    .on_click(click).child(label);
}

// Options are [value, label].
export function segmented(t, id, options, value, pick) {
  return Tabs.new(id).flex().flex_none().p(2).gap(2).rounded(8).border_1().border_color(t.border).bg(t.background)
    .children(options.map(([x, label], i) => Tab.new(`${id}-${i}`).selected(x === value)
      .px(10).py(3).rounded(6).text_size(12).cursor_pointer()
      .border_1().border_color(x === value ? t.border : "#00000000").text_color(x === value ? t.foreground : t.muted)
      .when(x === value, (el) => el.bg(t.raised)).when(x !== value, (el) => el.hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => pick(x, cx)).child(label)));
}

// Options are [value, label]. The view keeps whether it is open.
export function dropdown(t, id, options, { value, open, setOpen, pick }) {
  const label = options.find(([x]) => x === value)?.[1] ?? value;
  const trigger = Button.new(id).w(200).flex().items_center().gap(8).px(12).py(6).rounded(7)
    .border_1().border_color(open ? t.accent : t.border)
    .bg(t.raised).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => setOpen(!open, cx))
    .child(div().flex_1().min_w(0).truncate().text_size(13).child(label)).child(icon("chevron-down", 12).text_color(t.dim));
  const item = ([x, name], i) => Button.new(`${id}-${i}`).w_full().flex().items_center().px(10).py(6).rounded(6)
    .text_size(13).cursor_pointer()
    .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { pick(x); setOpen(false, cx); })
    .child(div().flex_1().min_w(0).truncate().child(name)).when(x === value, (el) => el.child(icon("check", 13).text_color(t.accent)));
  return Popup.new(`${id}-popup`, trigger).when(open, (el) => el.content(v_flex().id(`${id}-list`)
    .w(200).max_h(240).overflow_y_scrollbar().p(4)
    .rounded(8).border_1().border_color(t.border).bg(t.popover).text_color(t.foreground)
    .on_mouse_down_out((_e, cx) => setOpen(false, cx)).children(options.map(item))));
}
