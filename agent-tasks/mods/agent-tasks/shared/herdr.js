// What several views do through Herdr.

import { appHome, checking, exec, focused, hc, knownAgents, layout, notify, openOverlay, panes, props, run, setShared, shared, spaces, window } from "herdr";
import { listedIssue } from "./issues.js";
import { listed } from "./pulls.js";
import { shownIn, stepsTo } from "./show.js";

// The focused pane's folder and machine, as in the changes mod.
export function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}

// Whether this copy of a panel shows. It can sit in the layout, in an overlay or in a pane. Hidden copies don't read.
// Panes() doesn't say which panel a pane has, so any pane of this mod in the shown tab counts.
export function visible(panel) {
  if (window()?.visible === false) return false;
  if (props()?.overlay) return true;
  const tab = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
  if (panes().some((p) => p.tab === tab && p.mod === "agent-tasks")) return true;
  return shownIn(layout(), panel) ?? false;
}

// Calls run(cx) every ms milliseconds while the panel shows. With null for the panel it always does, for the status view,
// which never shows. Starts nothing during herdr-app check, which warns about timers that still run.
export function every(cx, panel, ms, run) {
  if (!checking()) cx.timer.every(ms, (cx) => { if (panel === null || visible(panel)) run(cx); });
}

export const openUrl = (url) => exec("sh", ["-c", 'open "$1" || xdg-open "$1"', "sh", url]);

// What a link asks another panel to pick, as { panel, pick }. That panel clears it.
const SHOW = "agent-tasks.show";

export const hasPanel = (panel) => stepsTo(layout(), panel) !== null;

// Shows a panel with something picked, or returns false when the layout doesn't have that panel.
export function showPanel(panel, pick) {
  const steps = stepsTo(layout(), panel);
  if (!steps) return false;
  setShared(SHOW, { panel, pick });
  for (const [name, args] of steps) run(name, args);
  return true;
}

// Shows the issue with a key in the Linear panel, or opens its address when that doesn't list it.
export function openIssue(key, url) {
  const issue = listedIssue(shared("status.linear"), key);
  if (!issue || !showPanel("linear", issue.uuid)) openUrl(url);
}

// Shows a pull request in the PRs panel, or opens it in the browser when that doesn't list it: it has only open ones, and
// none of others that don't request the person's review.
export function openPull(url) {
  if (!listed(shared("status.pulls")).some((x) => x.url === url) || !showPanel("pulls", url)) openUrl(url);
}

// For a panel's render: calls picked with what a link asked it to pick.
export function takePick(cx, panel, picked) {
  if (checking() || shared(SHOW)?.panel !== panel) return;
  cx.spawn(async (cx) => {
    const asked = shared(SHOW);
    if (asked?.panel !== panel) return;
    setShared(SHOW, null);
    picked(asked.pick);
    cx.notify();
  });
}

// Through herdr-app, because run() in a mod doesn't say which terminal the new tab has.
const OPEN_TAB = 'command -v herdr-app >/dev/null || exit 127; HERDR_APP_HOME="$1" exec herdr-app do tab.new "$2"';

// Opens a tab with an agent and labels its terminal, so the views know what it works on. Takes the tab.new arguments and
// labels, { name: value }. Throws when the tab can't open. Without herdr-app the tab opens without labels.
export async function openAgentTab({ labels, ...tab }) {
  const r = await exec("sh", ["-c", OPEN_TAB, "sh", appHome(), JSON.stringify(tab)]);
  if (r.code === 127) return void run("tab.new", tab);
  let answer = null;
  try { answer = JSON.parse(r.stdout); } catch {}
  if (r.code !== 0) throw new Error(answer?.error ?? (r.stderr.trim() || `exit code ${r.code}`));
  const args = Object.entries(labels).map(([name, value]) => `${name}=${value}`);
  const set = answer?.terminal ? await hc(["label", answer.terminal, ...args]).catch((e) => ({ code: 1, stderr: String(e) }))
    : { code: 1, stderr: "Herdr didn't say which terminal it started" };
  if (set.code !== 0) notify({ title: "The agent started without labels", body: set.stderr.trim(), level: "error" });
}

// Starts an agent in a new tab of a space, on machine on, or shows its message first when the person wants that.
// tabFor gets the known agents and the settings, and returns what openAgentTab takes with text, the end of task that
// the person can edit, or null without an agent. One at a time per view.
export function startAgent(view, cx, { space, on }, tabFor) {
  if (view.starting) return;
  view.starting = true;
  cx.spawn(async () => {
    try {
      const settings = shared("status.settings") ?? {}, tab = tabFor(await knownAgents({ on }), settings);
      if (!tab) notify({ title: "Cannot start an agent", body: "No agent is installed on this machine", level: "error" });
      else {
        const { text, ...args } = tab, start = { space, ...args };
        if (settings.editBeforeStart) openOverlay({ mod: "agent-tasks", kind: "dialog", width: 600, props: { panel: "settings", start, text } });
        else await openAgentTab(start);
      }
    } catch (e) { notify({ title: "Cannot start an agent", body: String(e), level: "error" }); }
    view.starting = false;
  });
}
