// Which tasks the list shows, and in what order.
//
//   FILTERS, SORTS   what the two menus offer, as { key: label }. The first one is the default
//   choice           a saved key, or the first one when it is unknown
//   listed           the tasks that match the text and the filter, sorted. Checkouts are the folders of this project
//
// No Herdr imports, so node can load it.

import { inProject, problems } from "./text.js";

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

function needsAttention(task) {
  return ["needs you", "failed"].includes(task.runs[0]?.status) || problems(task).some(({ color }) => color === "blocked");
}
