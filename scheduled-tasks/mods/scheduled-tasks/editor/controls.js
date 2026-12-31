// The buttons and menus of the edit dialog and the panel.

import { div, svg } from "gpui-kit";
import { Button, Popover, h_flex, v_flex } from "gpui-base";
import { movedTo } from "./options.js";

export const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

export function textButton(t, id, label, click) {
  return Button.new(id).flex_none().text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
    .on_click(click).child(label);
}

export function button(t, id, label, solid, click, off = false) {
  return Button.new(id).disabled(off).flex_none().px(12).py(6).rounded(8).bg(solid && !off ? t.solid : t.raised).text_size(13)
    .text_color(off ? t.dim : solid ? t.solid_foreground : t.foreground)
    .when(!off, (el) => el.cursor_pointer().hover((s) => solid ? s.opacity(0.88) : s.bg(t.hover)).on_click(click)).child(label);
}

// A list that opens from a trigger. Items are { key, label, hint, checked, blocked, danger, line }, and only the first two
// are required: blocked is why an item can't be picked, and line draws a line before it. The caller keeps whether it is open.
// At is the item that the arrow keys are on, and move changes it. Focus and scroll are the handles of the open list.
export function popupMenu(t, id, trigger, items, { open, setOpen, choose, at, move, focus, scroll, width, anchor = null }) {
  const pick = (item, cx) => { if (!item.blocked) { setOpen(false, cx); choose(item, cx); } };
  // Escape goes on to the dialog, which closes the menu.
  const listKey = ({ key }, cx) => {
    const to = movedTo(key, at, items.length);
    if (to !== null) move(to, cx);
    else if ((key === "enter" || key === "space") && items[at]) pick(items[at], cx);
    else return;
    cx.stop_propagation();
  };
  const triggerKey = ({ key }, cx) => {
    if (open || !["enter", "space", "down", "up"].includes(key)) return;
    cx.stop_propagation();
    setOpen(true, cx);
  };
  const row = (item, i) => {
    const { key, label, hint, checked, blocked, danger, line } = item;
    const button = Button.new(`${id}-${key || i}`).disabled(Boolean(blocked)).w_full().flex().flex_none().gap(12).items_center()
      .px(10).py(6).rounded(6).when(i === at, (el) => el.bg(t.selected)).when(Boolean(blocked), (el) => el.tooltip(blocked ?? ""))
      .when(!blocked, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => pick(item, cx)))
      .child(v_flex().flex_1().min_w(0).text_color(blocked ? t.dim : danger ? t.blocked : t.foreground)
        .child(div().text_size(13).truncate().child(label))
        .when(Boolean(hint), (el) => el.child(div().text_size(11.5).truncate().text_color(t.dim).child(hint ?? ""))))
      .when(Boolean(checked), (el) => el.child(icon("check", 13).text_color(t.muted)));
    return v_flex().w_full().flex_none().when(Boolean(line), (el) => el.child(div().mx(10).my(4).h(1).bg(t.border))).child(button);
  };
  // The trigger is not a Button, because the Popover owns the press.
  return Popover.new(`${id}-menu`).when(Boolean(anchor), (el) => el.anchor(anchor ?? "top_left"))
    .open(open).on_open_change(setOpen).track_focus(focus)
    .trigger(trigger.id(id).tab_index(0).on_key_down(triggerKey))
    .content(v_flex().id(`${id}-list`).track_focus(focus).on_key_down(listKey).track_scroll(scroll)
      .w(width).max_h(260).overflow_y_scroll().p(4).rounded(10)
      .border_1().border_color(t.border).bg(t.popover).text_color(t.foreground).shadow_lg().children(items.map(row)));
}

// Picks a value. Options are [value, label, hint], and the hint is optional. A plain one has no background until the pointer
// is on it. Glyph is the name of an icon, and optional. The rest is for popupMenu.
export function menu(t, id, options, { value, pick, plain = false, glyph = null, ...list }) {
  const label = options.find(([x]) => x === value)?.[1] ?? value;
  const trigger = h_flex().flex_none().gap(6).px(plain ? 8 : 10).py(6).items_center().rounded(8).text_size(13).cursor_pointer()
    .focus((s) => s.bg(t.hover)).when(!plain, (el) => el.bg(t.raised)).when(list.open, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
    .when(Boolean(glyph), (el) => el.child(icon(glyph ?? "", 13).text_color(t.muted)))
    .child(div().max_w(280).truncate().child(label)).child(icon("chevron-down", 12).text_color(t.dim));
  const items = options.map(([key, label, hint]) => ({ key, label, hint, checked: key === value }));
  return popupMenu(t, id, trigger, items, {
    ...list, choose: ({ key }, cx) => pick(key, cx), width: options.some(([, , hint]) => hint) ? 260 : 160,
  });
}
