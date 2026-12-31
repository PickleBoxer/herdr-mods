// Runs the agent-schedule script, for the panel and the edit dialog.

import { appHome, exec, home, layout, panes, spaces } from "herdr";
import { SETUP_SKILL, setUpWithClaude } from "../panel/open.js";

// The key in shared() with the time of the last save, so that the panel reads the tasks again.
export const SAVED = "scheduled-tasks.saved";
// The one with the last rename, as { from, to }, so that the page of that task stays open.
export const RENAMED = "scheduled-tasks.renamed";

export const agentSchedule = (...args) => exec(`${appHome()}/mods/scheduled-tasks/bin/agent-schedule`, args);

// The skills that a prompt can call in this folder, as a list of { name, description }.
export async function readSkills(folder) {
  const { code, stdout, stderr } = await agentSchedule("skills", folder);
  if (code !== 0) throw new Error(stderr.trim() || `exit code ${code}`);
  return JSON.parse(stdout);
}

// The commands that open Claude to set up a task. Claude would only say that it doesn't know the command, so this looks for
// the skill first, and throws when it is missing. Folder can start with ~, or be empty.
export async function setupSteps(folder, text) {
  const skills = await readSkills(folder);
  if (!skills.some(({ name }) => name === SETUP_SKILL)) {
    throw new Error(`The ${SETUP_SKILL} skill is not installed. The README of scheduled-tasks says how.`);
  }
  const path = folder ? folder.replace(/^~(?=\/|$)/, home()) : home();
  return setUpWithClaude({ folder: path, text }, { layout: layout(), panes: panes(), spaces: spaces() });
}

// Like agentSchedule, for a command on one task. Throws with the errors that the script prints.
export async function changeTask(command, name, ...args) {
  const { code, stderr } = await agentSchedule(command, name, ...args);
  if (code !== 0) throw new Error(stderr.trim().replaceAll(`${name}: `, "") || `exit code ${code}`);
}
