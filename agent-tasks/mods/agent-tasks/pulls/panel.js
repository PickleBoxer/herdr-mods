// The PRs panel: your open pull requests, the ones that request your review, and the details of the picked one.

import { div } from "gpui-kit";
import { v_flex, h_flex, InputState } from "gpui-base";
import { checking, setShared, shared, theme } from "herdr";
import { ago } from "../shared/ago.js";
import { FolderTasks } from "../shared/folder-tasks.js";
import { everyWhileVisible, goToAgent, hasPanel, openIssue, openUrl, redrawAges, showPanel, takePick } from "../shared/herdr.js";
import { keysIn, pullIssue } from "../shared/issues.js";
import { PullWork } from "../shared/pull-work.js";
import { inTab, listed, status } from "../shared/pulls.js";
import { filterField, icon, refreshButton, workTabs } from "../shared/ui.js";
import { TABS, cut, filtered, inRepos, message, nameOf, numberColor, shownPull, states } from "./list.js";

const POLL = 30_000;

export default class Pulls {
  init(cx) {
    this.tab = "all";
    this.picked = undefined; // A pull request's address. Undefined shows the first one's details, null none.
    this.linked = null; // { url, folder } of the one that a link asked for.
    this.input = InputState.new({ placeholder: "Filter pull requests" });
    this.input.on("change", (_e, cx) => cx.notify());
    this.tasks = new FolderTasks("pulls", POLL, () => shared("status.pulls"));
    this.work = new PullWork("pulls", POLL, this.tasks);
    this.starting = false;
    redrawAges(cx, "pulls");
    everyWhileVisible(cx, "pulls", POLL, (cx) => { this.work.read(cx); this.tasks.read(cx); });
  }

  wantIssues(cx, pulls, data) {
    if (checking() || !data || !shared("status.linear")?.key) return;
    // Branches first, so the limit drops the keys from titles before them.
    const keys = [...pulls.map((x) => x.branch), ...pulls.map((x) => x.title)].flatMap(keysIn);
    const want = { at: JSON.stringify([data.on, data.cwd]), ids: [...new Set(keys)].slice(0, 100), urls: pulls.map((x) => x.url) };
    if (JSON.stringify(shared("status.linear.want.pulls")) !== JSON.stringify(want)) cx.spawn(async () => setShared("status.linear.want.pulls", want));
  }

  tabs(t, pulls) {
    return h_flex().flex_none().px(8).py(6).gap(2).children(TABS.map(([id, label]) => h_flex().id(`pulls-tab-${id}`).h(26).px(8).gap(5)
      .items_center().rounded(7).text_size(12).cursor_pointer().text_color(this.tab === id ? t.foreground : t.muted)
      .when(this.tab === id, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.tab = id; cx.notify(); })
      .child(label).child(div().text_size(11).text_color(t.dim).child(String(pulls.filter((x) => inTab(x, id)).length)))));
  }

  pull(t, x, name, shown) {
    const [text, color] = status(x);
    return v_flex().id(`pull-${x.url}`).h(46).px(8).gap(2).flex_none().justify_center().rounded(7).cursor_pointer()
      .when(shown, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(x.title)
      .on_click((_e, cx) => { this.picked = shown ? null : x.url; cx.notify(); })
      .child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).truncate().child(x.title))
        .child(div().flex_none().text_size(11.5).text_color(t[numberColor(x)]).child(name)))
      .child(h_flex().gap(8).items_center().text_size(11.5).child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(x.branch))
        .child(div().flex_none().text_color(t[color]).child(text)));
  }

  details(t, x, name) {
    const linked = pullIssue(x, shared("status.linear")), work = this.work.of(x), { task, agent, jobs } = work;
    const button = (id, label, tooltip, click, solid = false) => h_flex().id(id).h(32).px(8).flex_1().min_w(0).items_center().justify_center().rounded(8)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground).text_size(12).cursor_pointer().tooltip(tooltip)
      .when(!solid, (el) => el.hover((s) => s.bg(t.hover))).on_click(click).child(div().min_w(0).truncate().child(label));
    const chip = ({ icon: glyph, color, text }) => h_flex().h(20).px(6).gap(4).flex_none().items_center().rounded(5).bg(t[color] + "26").text_color(t[color])
      .text_size(10.5).font_semibold().child(icon(glyph, 11).when(glyph === "spinner", (el) => el.spin(900))).child(text);
    const tabs = workTabs(t, [
      task && hasPanel("tasks") && { panel: "tasks", label: "Task", tooltip: task.title, click: () => showPanel("tasks", task.dir) },
      linked && { panel: "linear", label: linked.issue.id, click: () => openIssue(linked.issue.id, linked.issue.url),
        tooltip: `${linked.issue.title} · ${linked.issue.state} (${{ attachment: "linked in Linear", branch: "from the branch's name", title: "from the title" }[linked.by]})` },
      { panel: "pulls", label: name },
    ].filter(Boolean));
    return v_flex().id("pull-details").flex_none().border_t(1).border_color(t.border).child(tabs)
      .child(v_flex().px(14).pt(10).pb(12).gap(10)
        .child(v_flex().gap(4)
          .child(div().line_height("18px").font_medium().child(x.title))
          .child(h_flex().gap(5).items_center().text_size(11.5).text_color(t.dim).child(icon("git-branch", 11))
            .child(div().id("pull-branch").min_w(0).truncate().tooltip(x.branch).child(x.branch))))
        .child(h_flex().flex_wrap().gap(5).children(states(x).map(chip)))
        // Herdr keeps the last pull requests in a file, so after an update these can be missing until the next read.
        .when(Boolean(x.updated), (el) => el.child(h_flex().gap(14).text_size(11.5).text_color(t.dim)
          .child(h_flex().gap(5).items_center().child(icon("file-text", 11)).child(`${x.files} file${x.files === 1 ? "" : "s"}`)
            .child(div().text_color(t.ansi2).child(`+${x.add}`)).child(div().text_color(t.ansi1).child(`−${x.del}`)))
          .child(h_flex().id("pull-updated").gap(5).items_center().tooltip("Last change on GitHub").child(icon("clock", 11)).child(ago(x.updated))))))
      .child(v_flex().p(10).gap(8).border_t(1).border_color(t.border).child(h_flex().gap(8)
        .child(button("pull-open", "Open on GitHub", "Open on GitHub", () => openUrl(x.url)))
        .when(Boolean(agent), (el) => el.child(button("pull-agent", "Go to agent", `The agent ${{ label: "on this pull request", task: "on its task", folder: "in this checkout" }[agent.by]}: ${agent.status}`,
          () => goToAgent(agent.address)))))
        .when(jobs.length > 0, (el) => el.child(h_flex().gap(8).children(jobs.map((job) =>
          button(`pull-job-${job.name}`, job.name, job.tip, (_e, cx) => this.work.start(this, cx, job, x, work), true))))));
  }

  render(cx) {
    this.work.follow(cx);
    this.tasks.follow(cx);
    const t = theme(), data = shared("status.pulls"), repos = this.work.reposHere(data), folder = JSON.stringify([data?.on, data?.cwd]);
    takePick(cx, "pulls", (url) => { this.tab = "all"; this.input.set_value(""); this.picked = url; this.linked = { url, folder }; });
    const pulls = inRepos(listed(data), repos, this.linked?.folder === folder ? this.linked.url : null);
    this.wantIssues(cx, inRepos(pulls, repos), data);
    const list = filtered(pulls, this.tab, this.input.value()), shown = shownPull(list, this.picked);
    const empty = !pulls.length ? message(data, repos) : !list.length ? "No matching pull requests" : null;
    const note = (text) => div().p(8).flex_none().text_size(12).text_color(t.dim).child(text);
    return v_flex().id("pulls").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().flex_none().mx(8).mt(8).gap(4).items_center()
        .child(filterField(t, "pulls-filter", this.input)).child(refreshButton(t, "pulls-refresh", "Read the pull requests again", data?.at)))
      .child(this.tabs(t, pulls))
      .child(v_flex().id("pull-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6).gap(2)
        .when(Boolean(data?.error), (el) => el.child(note(`Cannot read GitHub: ${data.error}`).text_color(t.blocked)))
        .when(Boolean(empty), (el) => el.child(note(empty)))
        .children(list.map((x) => this.pull(t, x, nameOf(x, pulls), x === shown)))
        // Also without a match: the pull request can be among those left out.
        .children(cut(data).map(note)))
      .when(Boolean(shown), (el) => el.child(this.details(t, shown, nameOf(shown, pulls))));
  }
}
