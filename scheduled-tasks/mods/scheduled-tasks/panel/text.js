// What the panel says about a task from "agent-schedule list --json", and which tasks belong to a project.
//
//   nextRun        when it runs next, or why it doesn't
//   lastRun        { text, color } of the current or last run, or null. Color is a name in Herdr's theme
//   problems       a list of { text, color }: errors of the task file, a missing sync or node, and why the last run failed
//   pastRun        { time, status, color, duration, reason } of a run. Time is when it started
//   details        what a task does, as a list of [title, text, hint] with the names of the edit dialog. The hint is
//                  optional. Empty for a broken one
//   actions        a list of { label, command, hash, blocked, confirm }. Command is one of agent-schedule, or "edit" for the
//                  dialog, hash is of the shown version, for enable, blocked says why it can't run now, and confirm is what to ask first
//   menuActions    the actions for its menu, with "open" for its last run. Line says that a line comes before it
//   cardActions    the same for the menu on a card, where Resume only shows the task
//   when           a time from now on, like "tomorrow 08:00"
//   repeats        its schedule, or null when it doesn't repeat
//   checkoutsIn    the folders in the output of "git worktree list --porcelain"
//   inProject      whether a task's folder is in one of these folders
//
// No Herdr imports, so node can load it. Herdr's own engine has no Intl, so the dates are made by hand.

import { MODELS, MODES } from "../editor/options.js";
import { duration } from "../shared/duration.js";
import { onceTime } from "../shared/schedule.js";
import { readFields } from "../shared/task-file.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MINUTE = 60_000;
const COLORS = { running: "working", "needs you": "blocked", finished: "done", failed: "blocked", skipped: "dim" };
const NOT_SYNCED = { text: "The task file is new or changed. Run agent-schedule sync", color: "blocked" };

export function nextRun({ next, enabled, synced, jobError, errors, details: values, runs }, now = new Date()) {
  if (errors.length) return "Broken";
  if (!enabled) return "Paused";
  if (!synced || jobError) return "Not scheduled";
  if (next) return `Next: ${when(new Date(next), now)}`;
  const time = values && onceTime(values.schedule);
  return time ? onceResult(time, runs, now) : "Only by hand";
}

// After the only time of a task. A run by hand counts too.
function onceResult(time, runs, now) {
  // launchd can start a job slightly early, and the runner needs a moment to save its run.
  const since = runs.filter(({ started }) => new Date(started) >= time - MINUTE);
  if (since.some(({ status }) => status === "finished")) return "Done";
  if (now - time < MINUTE || since.some(({ status }) => status !== "skipped")) return "No next run";
  return `Missed: ${pastDay(time, now)} ${clock(time)}`;
}

export function lastRun({ runs: [run] }, now = new Date()) {
  if (!run) return null;
  const label = capitalized(run.status);
  return { text: run.ended ? `${label} ${ago(new Date(run.ended), now)}` : label, color: COLORS[run.status] };
}

export function problems({ enabled, synced, jobError, errors, runs: [run] }) {
  return [
    ...errors.map((text) => ({ text, color: "blocked" })),
    // One of them is enough, because a sync solves both.
    ...(errors.length ? [] : jobError ? [{ text: capitalized(jobError), color: "blocked" }] : enabled && !synced ? [NOT_SYNCED] : []),
    // The errors already say it when the task file broke the last run.
    ...(run?.reason && !errors.length ? [{ text: `Last run ${run.status}: ${run.reason}`, color: COLORS[run.status] }] : []),
  ];
}

// A skipped run has no duration, because Claude did not start.
export function pastRun(run, now = new Date()) {
  const { status, reason } = run, time = new Date(run.started);
  return {
    time: `${pastDay(time, now)} ${clock(time)}`, status: capitalized(status), color: COLORS[status],
    duration: status === "skipped" ? "" : duration(run), reason,
  };
}

export function details({ folder, details: values }) {
  if (!values) return [];
  const { schedule, permissions, model, deny, check, maxLate, prompt } = values;
  const late = maxLate && [[Math.floor(maxLate / 60), "h"], [maxLate % 60, "m"]].filter(([n]) => n).map((x) => x.join("")).join(" ");
  return [
    ["Instructions", prompt],
    ["Schedule", scheduleText(schedule)],
    ["Folder", folder],
    ["Permissions", ...named(MODES, permissions ?? "")],
    ["Model", ...(model ? named(MODELS, model) : [])],
    ["Denied tools", deny?.join(", ")],
    ["Check first", check],
    ["Skip when late", late && `More than ${late}`],
  ].filter(([, text]) => text);
}

// The name and hint of a value in a menu of the edit dialog. A file can have a model that the menu doesn't.
function named(options, value) {
  return (options.find(([x]) => x === value) ?? [value, value]).slice(1);
}

const DELETE = "Delete this task? Its file is removed for good. Its past runs stay.";

export function actions({ enabled, hash, text, synced, jobError, errors, runs: [run] }) {
  const working = run?.status === "running" || run?.status === "needs you";
  const broken = errors.length ? "Fix the task file first" : null;
  const noJob = jobError ? capitalized(jobError) : synced ? null : "Run agent-schedule sync first";
  // A running job can't be synced. Without a sync, a resumed task would not run on its schedule.
  const busy = working ? "Wait until the run is done" : null;
  return [
    { label: "Run now", command: "start", blocked: broken ?? (working ? "It is running" : noJob) },
    enabled ? { label: "Pause", command: "disable", blocked: busy } : { label: "Resume", command: "enable", hash, blocked: busy ?? broken },
    { label: "Edit", command: "edit", blocked: busy ?? (readFields(text) ? null : "Fix the task file by hand first") },
    { label: "Delete", command: "delete", blocked: busy, confirm: DELETE },
  ];
}

// Opens says whether the last run can be opened.
export function menuActions(task, opens) {
  const all = actions(task), blocked = opens ? null : task.runs.length ? "It has no conversation to open" : "No runs yet";
  return [...all.slice(0, -1), { label: "Open last run", command: "open", blocked, line: true }, { ...all.at(-1), line: true }];
}

// Claude can write a task, so the person sees all of it before it runs on its schedule.
export const cardActions = (all) =>
  all.map((action) => action.command === "enable" ? { label: "Resume…", command: "show", blocked: null } : action);

export function repeats({ details: values }) {
  return ["days", "hourly"].includes(values?.schedule.type) ? scheduleText(values.schedule) : null;
}

export const checkoutsIn = (output) =>
  output.split("\n").filter((line) => line.startsWith("worktree ")).map((line) => line.slice("worktree ".length));

export const inProject = ({ folder }, checkouts) =>
  Boolean(folder) && checkouts.some((dir) => folder === dir || folder.startsWith(`${dir.replace(/\/$/, "")}/`));

function capitalized(text) {
  return text[0].toUpperCase() + text.slice(1);
}

const twoDigits = (n) => String(n).padStart(2, "0");

function clock(time) {
  return [time.getHours(), time.getMinutes()].map(twoDigits).join(":");
}

function scheduleText({ type, days, year, month, day, hour, minute }) {
  if (type === "manual") return "Only by hand";
  if (type === "hourly") return `Every hour at :${twoDigits(minute)}`;
  if (type === "once") return `Once, ${day} ${MONTHS[month - 1]} ${year} ${twoDigits(hour)}:${twoDigits(minute)}`;
  const when = days.length === 7 ? "Every day" : days.join() === "1,2,3,4,5" ? "Weekdays" : days.map((day) => DAYS[day]).join(", ");
  return `${when} ${twoDigits(hour)}:${twoDigits(minute)}`;
}

// By date and not by 24 hours, because a day with a clock change is shorter or longer.
function midnight(date, days = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

export function when(time, now) {
  const days = [0, 1, 2, 3, 4, 5, 6, 7].find((n) => midnight(now, n) === midnight(time));
  const year = time.getFullYear() === now.getFullYear() ? "" : ` ${time.getFullYear()}`;
  const day = days === 0 ? "today" : days === 1 ? "tomorrow" : days === 7 ? `next ${DAYS[time.getDay()]}`
    : days ? DAYS[time.getDay()] : `${time.getDate()} ${MONTHS[time.getMonth()]}${year}`;
  return `${day} ${clock(time)}`;
}

function pastDay(time, now) {
  const days = [0, 1, 2, 3, 4, 5, 6].find((n) => midnight(now, -n) === midnight(time));
  return days === 0 ? "today" : days === 1 ? "yesterday" : days ? DAYS[time.getDay()] : `${time.getDate()} ${MONTHS[time.getMonth()]}`;
}

function ago(time, now) {
  const minutes = Math.floor((now - time) / MINUTE);
  return minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago`
    : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
}
