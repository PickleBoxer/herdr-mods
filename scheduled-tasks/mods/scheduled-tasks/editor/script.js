// Runs the agent-schedule script, for the panel and the edit dialog.

import { appHome, exec } from "herdr";

// The key in shared() with the time of the last save, so that the panel reads the tasks again.
export const SAVED = "scheduled-tasks.saved";

export const agentSchedule = (...args) => exec(`${appHome()}/mods/scheduled-tasks/bin/agent-schedule`, args);

// Like agentSchedule, for a command on one task. Throws with the errors that the script prints.
export async function changeTask(command, name, ...args) {
  const { code, stderr } = await agentSchedule(command, name, ...args);
  if (code !== 0) throw new Error(stderr.trim().replaceAll(`${name}: `, "") || `exit code ${code}`);
}
