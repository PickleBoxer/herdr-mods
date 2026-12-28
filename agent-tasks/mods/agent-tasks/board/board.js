// The board that shows in place of the terminals: a card per active agent, from all spaces.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared, theme } from "herdr";
import { ago } from "../shared/ago.js";
import { allAgents, goToAgent, redrawAges } from "../shared/herdr.js";
import { icon } from "../shared/ui.js";
import { cardTitle, columns } from "./cards.js";

const STATUS = { blocked: "Needs you", done: "Finished", working: "Working" };

export default class Board {
  init(cx) {
    this.focus = cx.focus_handle();
    redrawAges(cx, "board");
  }

  // Else the keys still go to the terminal behind the board.
  takeKeyboard(cx) {
    const opened = shared("agent-tasks.board");
    if (opened === this.opened) return;
    this.opened = opened;
    cx.spawn(async () => this.focus.focus());
  }

  card(t, agent) {
    const { program } = agent;
    return v_flex().id(`card-${agent.address}`).flex_none().p(10).gap(7).rounded(8).border(1).border_color(t.border).bg(t.chrome)
      .child(h_flex().gap(6).items_center().text_size(11).text_color(t.dim)
        .when(Boolean(program?.icon), (el) => el.child(program.tint ? svg(program.icon).size(12).flex_none() : image(program.icon).size(12).flex_none()))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child([agent.space, agent.on].filter(Boolean).join(" · ")))
        .when(Boolean(agent.since), (el) => el.child(div().flex_none().child(ago(agent.since)))))
      .child(div().line_height("18px").font_medium().child(cardTitle(agent)))
      .child(h_flex().gap(6).items_center().text_size(11.5).text_color(t.muted)
        .child(agent.status === "working" ? icon("spinner", 12).text_color(t.working).spin(900)
          : div().size(7).flex_none().rounded_full().bg(t[agent.status]))
        .child(div().flex_1().min_w(0).truncate().child(STATUS[agent.status]))
        .child(h_flex().id(`open-${agent.address}`).h(22).px(8).flex_none().items_center().rounded(5).bg(t.raised).text_size(11)
          .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Go to the agent's terminal")
          .on_click(() => goToAgent(agent.address)).child("Open")));
  }

  column(t, { name, color, agents }) {
    return v_flex().flex_1().min_w(0).h_full().min_h(0).gap(8)
      .child(h_flex().h(24).px(4).gap(8).flex_none().items_center().text_size(12)
        .child(div().size(7).flex_none().rounded_full().bg(t[color])).child(div().min_w(0).truncate().font_medium().child(name))
        .child(div().text_color(t.dim).child(String(agents.length))))
      .child(v_flex().id(`column-${color}`).flex_1().min_h(0).gap(8).overflow_y_scroll().children(agents.map((a) => this.card(t, a))));
  }

  render(cx) {
    this.takeKeyboard(cx);
    const t = theme(), all = columns(allAgents());
    const root = v_flex().id("board").track_focus(this.focus).size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13);
    if (!all.some((c) => c.agents.length)) return root.items_center().justify_center().text_color(t.dim).child("No agent is working or needs you");
    return root.child(h_flex().flex_1().min_h(0).p(12).gap(10).items_start().children(all.map((c) => this.column(t, c))));
  }
}
