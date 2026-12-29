// The buttons and menus of the edit dialog.

import { div, svg } from "gpui-kit";
import { Button, Popover, h_flex, v_flex } from "gpui-base";
import { movedTo } from "./options.js";

export const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

export function textButton(t, id, label, click) {
  return Button.new(id).flex_none().text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
    .on_click(click).child(label);
}

export function button(t, id, label, solid, click) {
  return Button.new(id).flex_none().px(12).py(6).rounded(8).bg(solid ? t.solid : t.raised).text_size(13)
    .text_color(solid ? t.solid_foreground : t.foreground).cursor_pointer()
    .hover((s) => solid ? s.opacity(0.88) : s.bg(t.hover)).on_click(click).child(label);
}

// Options are [value, label, hint], and the hint is optional. The dialog keeps whether it is open. A plain one has no
// background until the pointer is on it. Glyph is the name of an icon, and optional. At is the item that the arrow keys are
// on, and move changes it. Focus and scroll are the handles of the open list.
export function menu(t, id, options, { value, open, setOpen, pick, at, move, focus, scroll, plain = false, glyph = null }) {
  const label = options.find(([x]) => x === value)?.[1] ?? value;
  const choose = ([x], cx) => { pick(x, cx); setOpen(false, cx); };
  // Escape goes on to the dialog, which closes the menu.
  const listKey = ({ key }, cx) => {
    const to = movedTo(key, at, options.length);
    if (to !== null) move(to, cx);
    else if ((key === "enter" || key === "space") && options[at]) choose(options[at], cx);
    else return;
    cx.stop_propagation();
  };
  const triggerKey = ({ key }, cx) => {
    if (open || !["enter", "space", "down", "up"].includes(key)) return;
    cx.stop_propagation();
    setOpen(true, cx);
  };
  // Not a Button, because the Popover owns the press.
  const trigger = h_flex().id(id).flex_none().gap(6).px(plain ? 8 : 10).py(6).items_center().rounded(8).text_size(13).cursor_pointer()
    .tab_index(0).on_key_down(triggerKey).focus((s) => s.bg(t.hover))
    .when(!plain, (el) => el.bg(t.raised)).when(open, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
    .when(Boolean(glyph), (el) => el.child(icon(glyph ?? "", 13).text_color(t.muted)))
    .child(div().max_w(280).truncate().child(label)).child(icon("chevron-down", 12).text_color(t.dim));
  const item = (option, i) => {
    const [x, name, hint] = option;
    return Button.new(`${id}-${i}`).w_full().flex().flex_none().gap(12).items_center().px(10).py(6)
      .rounded(6).cursor_pointer().when(i === at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => choose(option, cx))
      .child(v_flex().flex_1().min_w(0).child(div().text_size(13).truncate().child(name))
        .when(Boolean(hint), (el) => el.child(div().text_size(11.5).truncate().text_color(t.dim).child(hint ?? ""))))
      .when(x === value, (el) => el.child(icon("check", 13).text_color(t.muted)));
  };
  return Popover.new(`${id}-menu`).open(open).on_open_change(setOpen).track_focus(focus).trigger(trigger)
    .content(v_flex().id(`${id}-list`).track_focus(focus).on_key_down(listKey).track_scroll(scroll)
      .w(options.some(([, , hint]) => hint) ? 260 : 160).max_h(260).overflow_y_scroll().p(4).rounded(10)
      .border_1().border_color(t.border).bg(t.popover).text_color(t.foreground).shadow_lg().children(options.map(item)));
}
