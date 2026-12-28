// Creates the task of an issue and starts an agent on it, for the Linear panel and the board.

import { exec, notify, shared } from "herdr";
import { CREATE, newTask } from "./create-task.js";
import { activeSpace, canOpenTab } from "./herdr.js";
import { errorOf, failedRun } from "./shell.js";
import { startAgent } from "./start-agent.js";
import { startTab } from "./task-agents.js";

export const canStartIssue = () => canOpenTab(shared("status.linear")?.on);

// Tasks is the view's FolderTasks.
export function createIssueTask(view, cx, issue, tasks) {
  if (view.creating) return;
  view.creating = true;
  const { cwd, on } = shared("status.linear"), { slug, text } = newTask(issue);
  cx.spawn(async (cx) => {
    const r = await exec("sh", ["-c", CREATE, "sh", slug, text], { cwd, on }).catch(failedRun);
    view.creating = false;
    if (r.code !== 0) notify({ title: "Cannot create the task", level: "error",
      body: r.code === 4 ? `.agents/tasks/${slug} exists, but doesn't name ${issue.id}` : errorOf(r) });
    tasks.read(cx);
  });
}

export function startIssue(view, cx, issue, task) {
  startAgent(view, cx, { space: activeSpace().id, on: shared("status.linear").on },
    (known, settings) => startTab(task, known, settings, issue));
}
