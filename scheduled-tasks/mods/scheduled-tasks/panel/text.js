// What the panel says about a task from "agent-schedule list --json", and which tasks belong to a project.
//
//   nextRun        when it runs next, or why it doesn't
//   lastRun        { text, color } of the current or last run, or null. Color is a name in Herdr's theme
//   problems       a list of { text, color }: what the person should know: errors of the task file, a missing sync, why the last run failed
//   checkoutsIn    the folders in the output of "git worktree list --porcelain"
//   inProject      whether a task's folder is in one of these folders
//
// No Herdr imports, so node can load it. Herdr's own engine has no Intl, so the dates are made by hand.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MINUTE = 60_000;
const COLORS = { running: "working", "needs you": "blocked", finished: "done", failed: "blocked", skipped: "dim" };
const NOT_SYNCED = { text: "The task file is new or changed. Run agent-schedule sync", color: "blocked" };

export function nextRun({ next, enabled, synced, errors }, now = new Date()) {
  if (errors.length) return "Broken";
  if (!enabled) return "Paused";
  if (!synced) return "Not scheduled";
  return next ? `Next: ${when(new Date(next), now)}` : "Only by hand";
}

export function lastRun({ runs: [run] }, now = new Date()) {
  if (!run) return null;
  const label = run.status[0].toUpperCase() + run.status.slice(1);
  return { text: run.ended ? `${label} ${ago(new Date(run.ended), now)}` : label, color: COLORS[run.status] };
}

export function problems({ enabled, synced, errors, runs: [run] }) {
  return [
    ...errors.map((text) => ({ text, color: "blocked" })),
    ...(enabled && !synced && !errors.length ? [NOT_SYNCED] : []),
    // The errors already say it when the task file broke the last run.
    ...(run?.reason && !errors.length ? [{ text: `Last run ${run.status}: ${run.reason}`, color: COLORS[run.status] }] : []),
  ];
}

export const checkoutsIn = (output) =>
  output.split("\n").filter((line) => line.startsWith("worktree ")).map((line) => line.slice("worktree ".length));

export const inProject = ({ folder }, checkouts) =>
  Boolean(folder) && checkouts.some((dir) => folder === dir || folder.startsWith(`${dir.replace(/\/$/, "")}/`));

function when(time, now) {
  const midnight = (date, days = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
  const clock = [time.getHours(), time.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
  const days = [0, 1, 2, 3, 4, 5, 6].find((n) => midnight(now, n) === midnight(time));
  const day = days === 0 ? "today" : days === 1 ? "tomorrow" : days ? DAYS[time.getDay()] : `next ${DAYS[time.getDay()]}`;
  return `${day} ${clock}`;
}

function ago(time, now) {
  const minutes = Math.floor((now - time) / MINUTE);
  return minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago`
    : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
}
