// Which tasks the list shows, and in what order.
//
//   FILTERS, SORTS   what the two menus offer, as { key: label }. The first one is the default
//   choice           a saved key, or the first one when it is unknown
//   rowStatus        { text, color } for the row in the sidebar, or null: how many tasks need attention, else what runs, else
//                    when the next one runs, without a color
//   listed           the tasks that match the text and the filter, sorted. Checkouts are the folders of this project
//
// No Herdr imports, so node can load it.

import { inProject, problems, when } from "./text.js";

export const FILTERS = { all: "All tasks", project: "This project", active: "Active", paused: "Paused", attention: "Needs attention" };
export const SORTS = { next: "Next run", last: "Last run", name: "Name" };

export const choice = (options, saved) => Object.hasOwn(options, saved ?? "") ? saved : Object.keys(options)[0];

export function listed(tasks, { text, filter, sort, checkouts }) {
  const wanted = text.trim().toLowerCase();
  const keep = {
    all: () => true, project: (task) => inProject(task, checkouts), active: (task) => task.enabled, paused: (task) => !task.enabled,
    attention: needsAttention,
  }[filter];
  const found = ({ name, details }) => `${name}\n${details?.prompt ?? ""}`.toLowerCase().includes(wanted);
  const byName = (a, b) => a.name < b.name ? -1 : 1;
  const time = (value, missing) => value ? new Date(value).getTime() : missing;
  const by = {
    next: (a, b) => time(a.next, Number.MAX_VALUE) - time(b.next, Number.MAX_VALUE),
    last: (a, b) => time(b.runs[0]?.started, 0) - time(a.runs[0]?.started, 0),
    name: () => 0,
  }[sort];
  return tasks.filter((task) => keep(task) && found(task)).sort((a, b) => by(a, b) || byName(a, b));
}

export function rowStatus(tasks, now = new Date()) {
  const attention = tasks.filter(needsAttention).length, running = tasks.filter(({ runs }) => runs[0]?.status === "running").length;
  if (attention) return { text: `${attention} ${attention === 1 ? "needs" : "need"} attention`, color: "blocked" };
  if (running) return { text: running === 1 ? "Running" : `${running} running`, color: "working" };
  const [next] = tasks.map((task) => task.next).filter(Boolean).sort();
  return next ? { text: when(new Date(next), now).replace(/^today /, ""), color: null } : null;
}

function needsAttention(task) {
  return ["needs you", "failed"].includes(task.runs[0]?.status) || problems(task).some(({ color }) => color === "blocked");
}
