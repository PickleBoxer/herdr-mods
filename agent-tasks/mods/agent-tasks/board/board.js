// The board that shows in place of the terminals: a card per piece of work, with its agents, issue and pull requests.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared, theme } from "herdr";
import { ago } from "../shared/ago.js";
import { FolderTasks } from "../shared/folder-tasks.js";
import { allAgents, everyWhileVisible, goToAgent, redrawAges } from "../shared/herdr.js";
import { stateColor } from "../shared/issues.js";
import { listed, status } from "../shared/pulls.js";
import { icon } from "../shared/ui.js";
import { cardTitle, cardsOf, columns } from "./cards.js";

const POLL = 10_000;
const STATUS = { blocked: "Needs you", done: "Finished", working: "Working", idle: "Idle" };
const PRIORITY = { 1: "Urgent", 2: "High" };

export default class Board {
  init(cx) {
    this.focus = cx.focus_handle();
    this.tasks = new FolderTasks("board", POLL, () => shared("status.linear"));
    redrawAges(cx, "board");
    everyWhileVisible(cx, "board", POLL, (cx) => this.tasks.read(cx));
  }

  // Else the keys still go to the terminal behind the board.
  takeKeyboard(cx) {
    const opened = shared("agent-tasks.board");
    if (opened === this.opened) return;
    this.opened = opened;
    cx.spawn(async () => this.focus.focus());
  }

  line(mark, text) {
    return h_flex().min_h(22).gap(6).items_center().text_size(11.5).child(mark).child(div().flex_1().min_w(0).truncate().child(text));
  }

  agentLine(t, agent) {
    const mark = agent.status === "working" ? icon("spinner", 12).text_color(t.working).spin(900)
      : div().size(7).flex_none().rounded_full().bg(t[agent.status] ?? t.dim);
    return this.line(mark, STATUS[agent.status]).text_color(t.muted)
      .child(h_flex().id(`open-${agent.address}`).h(22).px(8).flex_none().items_center().rounded(5).bg(t.raised).text_size(11)
        .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Go to the agent's terminal")
        .on_click(() => goToAgent(agent.address)).child("Open"));
  }

  pullLine(t, pull) {
    const [text, color] = status(pull);
    return this.line(div().flex_none().text_color(t.muted).child(`#${pull.number}`), text).text_color(t[color]);
  }

  issueLine(t, issue) {
    return this.line(div().size(7).flex_none().rounded_full().bg(stateColor(issue)), issue.state).text_color(t.muted)
      .when(Boolean(PRIORITY[issue.priority]), (el) => el.child(div().flex_none()
        .when(issue.priority === 1, (el) => el.text_color(t.blocked)).child(PRIORITY[issue.priority])));
  }

  card(t, card) {
    const { issue, pulls, agents } = card, [agent] = agents;
    const place = agent ? [agent.space, agent.on].filter(Boolean).join(" · ") : pulls[0]?.repo.split("/")[1] ?? "";
    return v_flex().id(`card-${issue?.id ?? pulls[0]?.url ?? agent.address}`).flex_none().p(10).gap(6).rounded(8).border(1).border_color(t.border).bg(t.chrome)
      .when(Boolean(issue || place), (el) => el.child(h_flex().gap(6).items_center().text_size(11).text_color(t.dim)
        .when(Boolean(issue), (el) => el.child(div().flex_none().text_color(t.muted).child(issue.id)))
        .child(div().flex_1().min_w(0).truncate().child(place))
        .when(Boolean(agent?.since), (el) => el.child(div().flex_none().child(ago(agent.since))))))
      .child(div().line_height("18px").font_medium().child(cardTitle(card)))
      .children(agents.map((a) => this.agentLine(t, a))).children(pulls.map((x) => this.pullLine(t, x)))
      .when(!agents.length && !pulls.length, (el) => el.child(this.issueLine(t, issue)));
  }

  column(t, { id, name, color, cards }) {
    return v_flex().flex_1().min_w(200).h_full().min_h(0).gap(8)
      .child(h_flex().h(24).px(4).gap(8).flex_none().items_center().text_size(12)
        .child(div().size(7).flex_none().rounded_full().bg(t[color])).child(div().min_w(0).truncate().font_medium().child(name))
        .child(div().text_color(t.dim).child(String(cards.length))))
      .child(v_flex().id(`column-${id}`).flex_1().min_h(0).gap(8).overflow_y_scroll().children(cards.map((c) => this.card(t, c))));
  }

  render(cx) {
    this.takeKeyboard(cx);
    this.tasks.follow(cx);
    const t = theme(), linear = shared("status.linear"), pulls = shared("status.pulls");
    const all = columns(cardsOf({ agents: allAgents(), linear, pulls: listed(pulls), tasks: this.tasks.list() ?? [], checkouts: this.tasks.checkouts, on: linear?.on ?? null }));
    const errors = [linear?.error && `Cannot read Linear: ${linear.error}`, pulls?.error && `Cannot read GitHub: ${pulls.error}`].filter(Boolean);
    const root = v_flex().id("board").track_focus(this.focus).size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .children(errors.map((text) => div().flex_none().px(16).pt(10).text_size(12).text_color(t.blocked).child(text)));
    if (!all.some((c) => c.cards.length)) return root.child(h_flex().flex_1().items_center().justify_center().text_color(t.dim)
      .child(linear && pulls ? "No active agents, open issues or pull requests" : "Loading issues and pull requests…"));
    return root.child(h_flex().id("board-columns").flex_1().min_h(0).p(12).gap(10).items_start().overflow_x_scroll().children(all.map((c) => this.column(t, c))));
  }
}
