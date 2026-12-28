// Creates the task of an issue and starts an agent on it, for the Linear panel and the board.

import { exec, notify, shared, spaces } from "herdr";
import { CREATE, newTask } from "./create-task.js";
import { startAgent } from "./herdr.js";
import { startTab } from "./task-agents.js";

// A tab starts on its space's machine, so not when the issues are of a terminal on another one.
export const canStartIssue = () => spaces().some((s) => s.active && s.machine === shared("status.linear")?.on);

// Tasks is the view's FolderTasks.
export function createIssueTask(view, cx, issue, tasks) {
  if (view.creating) return;
  view.creating = true;
  const { cwd, on } = shared("status.linear"), { slug, text } = newTask(issue);
  cx.spawn(async (cx) => {
    const r = await exec("sh", ["-c", CREATE, "sh", slug, text], { cwd, on }).catch((e) => ({ code: 1, stderr: String(e) }));
    view.creating = false;
    if (r.code !== 0) notify({ title: "Cannot create the task", level: "error",
      body: r.code === 4 ? `.agents/tasks/${slug} exists, but doesn't name ${issue.id}` : r.stderr.trim() || `exit code ${r.code}` });
    tasks.read(cx);
  });
}

export function startIssue(view, cx, issue, task) {
  startAgent(view, cx, { space: spaces().find((s) => s.active).id, on: shared("status.linear").on }, (known, settings) => startTab(task, known, settings, issue));
}
