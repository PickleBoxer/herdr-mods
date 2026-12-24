// The PRs panel: your open pull requests and the ones that request your review, in the focused folder's repo and the
// repos directly inside it, and the details of the picked one. The status mod reads those of all repos (shared
// "status.pulls").

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, checking, exec, home, panes, run, setShared, shared, spaces, terminals, theme, window } from "herdr";
import { ago } from "../shared/ago.js";
import { hasPanel, openIssue, openUrl, showPanel, startAgent, takePick } from "../shared/herdr.js";
import { keysIn, pullIssue } from "../shared/issues.js";
import { checkoutOf } from "../shared/pulls.js";
import { agentsOn, fixesPull, namedTask } from "../tasks/agents.js";
import { pullTask } from "../tasks/branch.js";
import { FolderTasks } from "../tasks/folder.js";
import { CHECKOUTS, agentIn, agentOn, jobTab, jobsFor, parseCheckouts, parseRepos, spaceOf, workplaceOf } from "./checkouts.js";
import { CHECKS, REVIEW, TABS, cut, facts, filtered, inRepos, inTab, listed, message, shownPull } from "./pulls.js";

const POLL = 30_000;

// The shown space's machine, and the panes there with their folder and space.
function here() {
  const all = spaces(), on = all.find((s) => s.active)?.machine ?? null;
  const spaceOfTab = new Map(all.filter((s) => s.machine === on).flatMap((s) => s.tabs.map((x) => [x.id, s.id])));
  return { on, folders: panes().filter((p) => p.cwd && spaceOfTab.has(p.tab)).map((p) => ({ pane: p.pane, cwd: p.cwd, space: spaceOfTab.get(p.tab) })) };
}

// Only these agents have a folder, so not the helpers without a pane.
function agentsHere() {
  const { folders } = here(), terms = new Map(terminals().map((x) => [x.address, x]));
  return agents().flatMap((a) => {
    const cwd = folders.find((f) => f.pane === a.pane)?.cwd;
    const terminal = terms.get(a.address);
    return cwd ? [{ address: a.address, status: a.status, since: a.since, cwd, pull: terminal?.labels?.pull ?? null,
      ...namedTask(terminal), fixing: fixesPull(terminal) }] : [];
  });
}

export default class Pulls {
  init(cx) {
    this.tab = "all";
    this.picked = undefined; // A pull request's address. Undefined shows the first one's details, null none.
    this.linked = null; // The one a link asked for, as { url, folder }. Shows also when it is in another repo.
    this.input = InputState.new({ placeholder: "Filter pull requests" });
    this.input.on("change", (_e, cx) => cx.notify());
    this.checkouts = []; // Of the repos with an open pane, on the shown space's machine.
    this.repos = {}; // The repos of each folder's remotes, from parseRepos. Null when they can't be read.
    this.tasks = new FolderTasks(() => shared("status.pulls"));
    this.starting = false;
    if (checking()) return;
    cx.timer.every(60_000, (cx) => cx.notify()); // "5m ago" moves on.
    // Polled: a checkout can switch branches at any time.
    cx.timer.every(POLL, (cx) => { this.readCheckouts(cx); this.tasks.read(cx); });
  }

  // What the last read was for: another machine or folder needs a new one.
  // The focused folder isn't always a pane's, such as in a space without one.
  wanted() {
    const { on, folders } = here(), data = shared("status.pulls");
    return JSON.stringify([on, [...new Set([...folders.map((f) => f.cwd), ...(data?.on === on ? [data.cwd] : [])])].sort()]);
  }

  // The repos to show pull requests of, as message in pulls.js expects them. None when the focused terminal is on
  // another machine than its space.
  reposHere(data) { return !data || data.on === here().on ? this.repos && this.repos[data?.cwd] : []; }

  readCheckouts(cx) {
    if (checking() || window()?.visible === false || !listed(shared("status.pulls")).length) return;
    const want = this.wanted(), [on, folders] = JSON.parse(want);
    if (this.reading === want) return;
    if (on !== this.on) { this.on = on; this.checkouts = []; this.repos = {}; }
    this.reading = this.read = want;
    cx.spawn(async (cx) => {
      // Runs in the home folder, because a pane's folder can be gone.
      const r = folders.length ? await exec("sh", ["-c", CHECKOUTS, "sh", ...folders], { on }).catch(() => null) : { code: 0, stdout: "" };
      if (this.reading === want) this.reading = null;
      if (this.read !== want) return;
      const ok = r?.code === 0, data = shared("status.pulls");
      // After a failed read, the last ones are the best guess.
      if (!ok && this.repos?.[data?.cwd]) return;
      const checkouts = ok ? parseCheckouts(r.stdout) : this.checkouts, repos = ok ? parseRepos(r.stdout) : null;
      if (JSON.stringify([checkouts, repos]) === JSON.stringify([this.checkouts, this.repos])) return;
      this.checkouts = checkouts;
      this.repos = repos;
      cx.notify();
    });
  }

  // Asks the status mod for the issues of these pull requests. Without a Linear key, none show.
  wantIssues(cx, pulls, data) {
    if (checking() || !data || !shared("status.linear")?.key) return;
    // Branches first, so the limit drops keys from titles before them.
    const keys = [...pulls.map((x) => x.branch), ...pulls.map((x) => x.title)].flatMap(keysIn);
    const want = { at: JSON.stringify([data.on, data.cwd]), ids: [...new Set(keys)].slice(0, 100), urls: pulls.map((x) => x.url) };
    if (JSON.stringify(shared("status.linear.want.pulls")) !== JSON.stringify(want)) cx.spawn(async () => setShared("status.linear.want.pulls", want));
  }

  // In a new tab, not in an idle agent: that one can still be full of other work.
  start(job, x, checkout, task, cx) {
    const { on, folders } = here(), space = spaceOf(checkout, this.checkouts, folders) ?? spaces().find((s) => s.active)?.id;
    startAgent(this, cx, { space, on }, (known, settings) => jobTab(job, x, checkout, known, settings, pullIssue(x, shared("status.linear"))?.issue, task));
  }

  // Looks like the command palette's field. Escape clears it and gives the keyboard back.
  filter(t) {
    return h_flex().id("pulls-filter").h(28).px(9).gap(8).flex_1().min_w(0).items_center().rounded(7).bg(t.hover).text_color(t.dim)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        this.input.set_value("");
        this.input.blur();
        cx.stop_propagation();
        cx.notify();
      })
      .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none())
      .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground));
  }

  // When GitHub last answered, and a button to read it again now.
  refresh(t, at) {
    const busy = shared("status.refreshing");
    return h_flex().id("pulls-refresh").h(28).px(7).gap(5).flex_none().items_center().rounded(7).text_size(11.5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Read the pull requests again")
      .on_click(() => { if (!busy) setShared("status.refresh", Date.now()); })
      .when(Boolean(at), (el) => el.child(ago(at)))
      .child(svg("mods/agent-tasks/icons/refresh.svg").size(12).when(Boolean(busy), (el) => el.spin(900)));
  }

  tabs(t, pulls) {
    return h_flex().flex_none().px(8).py(6).gap(2).children(TABS.map(([id, label]) => h_flex().id(`pulls-tab-${id}`).h(26).px(8).gap(5)
      .items_center().rounded(7).text_size(12).cursor_pointer().text_color(this.tab === id ? t.foreground : t.muted)
      .when(this.tab === id, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.tab = id; cx.notify(); })
      .child(label).child(div().text_size(11).text_color(t.dim).child(String(pulls.filter((x) => inTab(x, id)).length)))));
  }

  pull(t, x, shown) {
    return v_flex().id(`pull-${x.url}`).h(46).px(8).gap(2).flex_none().justify_center().rounded(7).cursor_pointer()
      .when(shown, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(x.title)
      .on_click((_e, cx) => { this.picked = shown ? null : x.url; cx.notify(); })
      .child(div().truncate().child(x.title))
      .child(h_flex().gap(5).items_center().text_size(11.5).text_color(t.dim)
        .child(div().min_w(0).truncate().child(`${x.repo}#${x.number}`))
        .children(facts(x).map(([text, color]) => h_flex().gap(5).flex_none().child("·").child(div().text_color(t[color]).child(text)))));
  }

  details(t, x) {
    const linked = pullIssue(x, shared("status.linear")), checkout = checkoutOf(x, this.checkouts), all = agentsHere();
    const tasks = this.tasks.list() ?? [], task = pullTask(x, tasks), onTask = task && agentsOn(tasks, this.tasks.checkouts, all).get(task.dir);
    const agent = agentOn(x, checkout, this.checkouts, all, onTask);
    const place = workplaceOf(x, this.checkouts), jobs = place ? jobsFor(x, [agent, onTask, agentIn(place, this.checkouts, all)], place) : [];
    const button = (id, label, tooltip, click, solid = false) => h_flex().id(id).h(32).px(8).flex_1().min_w(0).items_center().justify_center().rounded(8)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground).text_size(12).cursor_pointer().tooltip(tooltip)
      .when(!solid, (el) => el.hover((s) => s.bg(t.hover))).on_click(click).child(div().min_w(0).truncate().child(label));
    const field = (name, [value, color]) => h_flex().gap(8).items_start().text_size(12.5).line_height("18px")
      .child(div().w(64).flex_none().text_color(t.dim).child(name)).child(div().flex_1().min_w(0).text_color(t[color]).child(value));
    return v_flex().id("pull-details").flex_none().border_t(1).border_color(t.border)
      .child(v_flex().px(14).py(12).gap(6)
        .child(div().text_size(11.5).text_color(t.accent).child(`${x.repo}#${x.number}`))
        .child(div().mb(4).font_medium().line_height("18px").child(x.title))
        .when(x.requested, (el) => el.child(field("Author", [x.author, "muted"])))
        .child(field("Checks", CHECKS[x.checks] ?? ["None", "muted"]))
        .child(field("Review", REVIEW[x.review] ?? ["None", "muted"]))
        // Only when there are some: status can't tell none from not known yet.
        .when(x.conflicts, (el) => el.child(field("Conflicts", ["With the base branch", "ansi1"])))
        .child(field("Branch", [x.branch, "muted"]))
        .when(Boolean(linked), (el) => el.child(div().id("pull-issue").cursor_pointer().on_click(() => openIssue(linked.issue.id, linked.issue.url))
          .tooltip(`${linked.issue.title} (${{ attachment: "linked in Linear", branch: "from the branch's name", title: "from the title" }[linked.by]})`)
          .child(field("Issue", [`${linked.issue.id} · ${linked.issue.state}`, "accent"]))))
        .when(Boolean(task), (el) => el.child(!hasPanel("tasks") ? field("Task", [task.title, "muted"])
          : div().id("pull-task").cursor_pointer().on_click(() => showPanel("tasks", task.dir)).tooltip("Show the task")
            .child(field("Task", [task.title, "accent"]))))
        .when(Boolean(checkout), (el) => el.child(field("Checkout", [checkout.path.replace(`${home()}/`, "~/"), "muted"]))))
      .child(v_flex().p(10).gap(8).border_t(1).border_color(t.border).child(h_flex().gap(8)
        .child(button("pull-open", "Open on GitHub", "Open on GitHub", () => openUrl(x.url)))
        .when(Boolean(agent), (el) => el.child(button("pull-agent", "Go to agent", `The agent ${{ label: "on this pull request", task: "on its task", folder: "in this checkout" }[agent.by]}: ${agent.status}`,
          () => run("agent.focus", { terminal: agent.address })))))
        .when(jobs.length > 0, (el) => el.child(h_flex().gap(8).children(jobs.map((job) =>
          button(`pull-job-${job.name}`, job.name, job.tip, (_e, cx) => this.start(job, x, place, task, cx), true))))));
  }

  render(cx) {
    if (this.wanted() !== this.read) this.readCheckouts(cx);
    this.tasks.follow(cx);
    const t = theme(), data = shared("status.pulls"), repos = this.reposHere(data), folder = JSON.stringify([data?.on, data?.cwd]);
    takePick(cx, "pulls", (url) => { this.tab = "all"; this.input.set_value(""); this.picked = url; this.linked = { url, folder }; });
    const pulls = inRepos(listed(data), repos, this.linked?.folder === folder ? this.linked.url : null);
    this.wantIssues(cx, inRepos(pulls, repos), data);
    const list = filtered(pulls, this.tab, this.input.value()), shown = shownPull(list, this.picked);
    const empty = !pulls.length ? message(data, repos) : !list.length ? "No matching pull requests" : null;
    const note = (text) => div().p(8).flex_none().text_size(12).text_color(t.dim).child(text);
    return v_flex().id("pulls").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().flex_none().mx(8).mt(8).gap(4).items_center().child(this.filter(t)).child(this.refresh(t, data?.at)))
      .child(this.tabs(t, pulls))
      .child(v_flex().id("pull-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(6).gap(2)
        .when(Boolean(data?.error), (el) => el.child(note(`Cannot read GitHub: ${data.error}`).text_color(t.blocked)))
        .when(Boolean(empty), (el) => el.child(note(empty)))
        .children(list.map((x) => this.pull(t, x, x === shown)))
        // Also without a match: the pull request can be among those left out.
        .children(cut(data).map(note)))
      .when(Boolean(shown), (el) => el.child(this.details(t, shown)));
  }
}
