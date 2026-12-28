// Shows a macOS notification. Herdr's own need its window, which can be closed during a run.

import { spawnSync } from "node:child_process";

// The texts are arguments, so nothing in them can run as AppleScript.
const SCRIPT = "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run";

// A run must not fail because of its notification, so this only prints what went wrong.
export function notify(title, text) {
  const { error, status, stderr } = spawnSync("osascript", ["-e", SCRIPT, title, text], { encoding: "utf8", timeout: 10_000 });
  if (error || status !== 0) console.error(`no notification: ${error?.message ?? stderr.trim()}`);
}
