// The PRs panel: your open pull requests and the ones that request your review, from all repos. The status mod reads
// them (shared "status.pulls").

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, setShared, shared, theme } from "herdr";
import { ago, cut, listed, message } from "./pulls.js";

const OPEN_URL = 'open "$1" || xdg-open "$1"';

export default class Pulls extends View {
  init(_props, cx) {
    cx.timer.every(60_000, (cx) => cx.notify()); // "5m ago" moves on.
  }

  // When GitHub last answered, and a button to read it again now.
  refresh(t, at) {
    const busy = shared("status.refreshing");
    return h_flex().id("pulls-refresh").h(24).px(6).gap(5).flex_none().items_center().rounded(6).text_size(11.5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Read the pull requests again")
      .on_click(() => { if (!busy) setShared("status.refresh", Date.now()); })
      .when(Boolean(at), (el) => el.child(ago(at)))
      .child(svg("mods/status/refresh.svg").size(12).when(Boolean(busy), (el) => el.spin(900)));
  }

  pull(t, x) {
    const checks = { failed: t.ansi1, running: t.working, passed: t.ansi2 };
    const facts = [x.requested && [`Review for ${x.author}`, t.accent], x.draft && ["Draft", t.dim], x.checks && [x.checks, checks[x.checks]]].filter(Boolean);
    return v_flex().id(`pull-${x.url}`).h(46).px(8).gap(2).flex_none().justify_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(`Open ${x.repo}#${x.number} in the browser`)
      .on_click(() => exec("sh", ["-c", OPEN_URL, "sh", x.url]))
      .child(div().truncate().child(x.title))
      .child(h_flex().gap(5).items_center().text_size(11.5).text_color(t.dim)
        .child(div().min_w(0).truncate().child(`${x.repo}#${x.number}`))
        .children(facts.map(([text, color]) => h_flex().gap(5).flex_none().child("·").child(div().text_color(color).child(text)))));
  }

  render() {
    const t = theme(), data = shared("status.pulls"), empty = message(data);
    const note = (text) => div().p(8).flex_none().text_size(12).text_color(t.dim).child(text);
    return v_flex().id("pulls").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().pl(14).pr(8).items_center().text_size(12.5)
        .child(div().flex_1().font_medium().child("Pull requests")).child(this.refresh(t, data?.at)))
      .child(v_flex().id("pull-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6).gap(2)
        .when(Boolean(data?.error), (el) => el.child(note(`Cannot read GitHub: ${data.error}`).text_color(t.blocked)))
        .when(Boolean(empty), (el) => el.child(note(empty)))
        .children(listed(data).map((x) => this.pull(t, x)))
        .children(cut(data).map(note)));
  }
}
