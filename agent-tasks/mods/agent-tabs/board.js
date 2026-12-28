// The switch between the terminals and the board of agent-tasks. Not in Herdr's sheet-tabs.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, focused, layout, run, setShared } from "herdr";
import { findNode } from "./sidebar.js";
import { LABELS, switchWidth } from "./switch-width.js";

const STACK = "main-stack";

export const boardShown = (root = layout()) => findNode(root, STACK)?.active === "board";

function showBoard() {
  if (!boardShown()) run("layout.select", { stack: STACK, child: "board" });
}

// The focused pane gets the keyboard back from the board.
export function showTerminals() {
  if (!boardShown()) return;
  run("layout.select", { stack: STACK, child: "main" });
  const pane = focused()?.pane;
  if (pane) run("pane.focus", { pane });
}

// Herdr's sidebar and keys only move the focus, so a new focused pane leaves the board. The time tells the board to
// take the keyboard, because its hidden copy doesn't notice that it shows again.
export function syncBoard(view, root) {
  const now = { shown: boardShown(root), pane: focused()?.pane ?? null }, before = view.board;
  view.board = now;
  if (!now.shown) return;
  if (!before?.shown) setShared("agent-tasks.board", Date.now());
  else if (before.pane && now.pane && before.pane !== now.pane) showTerminals();
}

// Room is what the tabs, the panel buttons and the switch have together. 0 without the board in the layout.
export const switchRoom = (root, room) => findNode(root, STACK) ? switchWidth(room) : 0;

// Returns no element, or one, for children().
export function boardSwitch(root, t, room, height) {
  const width = switchRoom(root, room);
  if (!width) return [];
  const board = boardShown(root), waiting = agents().filter((a) => a.status === "blocked").length;
  const side = (id, label, icon, on, action, count = 0) => h_flex().id(`switch-${id}`).h(22).px(9).gap(6).flex_none().items_center()
    .rounded(5).text_size(12).text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .accessibility_label(label).tooltip(count ? `${label}: ${count} ${count === 1 ? "needs" : "need"} you` : label)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
    .child(svg(icon).size(13).flex_none()).when(width === LABELS, (el) => el.child(label))
    .when(count > 0, (el) => el.child(div().text_size(10.5).font_semibold().text_color(t.blocked).child(String(count))));
  return [h_flex().h(height).self_end().flex_none().items_center()
    .child(h_flex().h(28).p(2).gap(2).items_center().rounded(8).border(1).border_color(t.border)
      .child(side("terminals", "Terminals", "mods/workspace-chrome/terminal.svg", !board, showTerminals))
      .child(side("board", "Board", "mods/agent-tabs/icons/board.svg", board, showBoard, waiting)))
    .child(div().w(1).h(18).mx(8).bg(t.border))];
}
