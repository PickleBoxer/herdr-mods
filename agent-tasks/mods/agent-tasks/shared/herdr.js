// What several views do through Herdr.

import { exec, focused, knownAgents, notify, openOverlay, panes, run, shared, spaces } from "herdr";

// The focused pane's folder and machine, as in the changes mod.
export function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}

export const openUrl = (url) => exec("sh", ["-c", 'open "$1" || xdg-open "$1"', "sh", url]);

// Starts an agent in a new tab of a space, on machine on, or shows its message first when the person wants that.
// tabFor gets the known agents and the settings, and returns the tab.new arguments with text, the end of task that the
// person can edit, or null without an agent. One at a time per view.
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
        else run("tab.new", start);
      }
    } catch (e) { notify({ title: "Cannot start an agent", body: String(e), level: "error" }); }
    view.starting = false;
  });
}
