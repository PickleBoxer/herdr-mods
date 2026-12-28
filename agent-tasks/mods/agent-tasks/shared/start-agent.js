// Starts an agent in a new tab, with labels that tell the panels what it works on.

import { appHome, exec, hc, knownAgents, notify, openOverlay, run, shared } from "herdr";
import { errorOf, failedRun } from "./shell.js";

const OPEN_TAB = 'command -v herdr-app >/dev/null || exit 127; HERDR_APP_HOME="$1" exec herdr-app do tab.new "$2"';

// Takes the arguments of tab.new, and labels as { name: value }. Throws when the tab can't open.
export async function openAgentTab({ labels, ...tab }) {
  const r = await exec("sh", ["-c", OPEN_TAB, "sh", appHome(), JSON.stringify(tab)]);
  if (r.code === 127) {
    run("tab.new", tab);
    return void notify({ title: "The agent started without labels", level: "error",
      body: "herdr-app isn't in the PATH, so the panels may not show what this agent works on" });
  }
  let answer = null;
  try { answer = JSON.parse(r.stdout); } catch {}
  if (r.code !== 0) throw new Error(answer?.error ?? errorOf(r));
  const args = Object.entries(labels).map(([name, value]) => `${name}=${value}`);
  const set = answer?.terminal ? await hc(["label", answer.terminal, ...args]).catch(failedRun)
    : { code: 1, stderr: "Herdr didn't say which terminal it started" };
  if (set.code !== 0) notify({ title: "The agent started without labels", body: set.stderr.trim(), level: "error" });
}

// TabFor gets the known agents and the settings. It returns what openAgentTab takes, text, the end of task that the
// person can edit, and optionally button, or null without an agent.
export function startAgent(view, cx, { space, on }, tabFor) {
  if (view.starting) return;
  view.starting = true;
  cx.spawn(async () => {
    try {
      const settings = shared("status.settings") ?? {}, tab = tabFor(await knownAgents({ on }), settings);
      if (!tab) notify({ title: "Cannot start an agent", body: "No agent is installed on this machine", level: "error" });
      else {
        const { text, button, ...args } = tab, start = { space, ...args };
        const dialog = { panel: "settings", start, text, button };
        if (settings.editBeforeStart) openOverlay({ mod: "agent-tasks", kind: "dialog", width: 600, props: dialog });
        else await openAgentTab(start);
      }
    } catch (e) { notify({ title: "Cannot start an agent", body: String(e), level: "error" }); }
    view.starting = false;
  });
}
