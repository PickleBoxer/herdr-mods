// The launchd jobs that start the tasks: one for each task, dev.agent-schedule.<name>.plist in ~/Library/LaunchAgents.
// Other jobs are never changed. A running job isn't either, because removing it from launchd stops its runner.
//
//   syncJobs            makes the jobs of a list of { name, task, hash } match it. Returns [name, what it did] for each
//   removeJobsExcept    removes the jobs of all other names, and returns the same
//   removeJob           removes the job of one name. Throws when it is running
//   isSynced            whether a task's job was made from the file with this hash
//   jobError            why launchd can't start a task's job, or null. Without node, nothing runs that could record it
//   startJob            starts a task's job now. Throws when the job is missing, old, running or has an error

import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { readText, unlessMissing, writeText } from "./files.js";
import { stableNode } from "./node-path.js";

const PREFIX = "dev.agent-schedule.";
const JOBS = join(homedir(), "Library/LaunchAgents");
const SYSTEM_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";
const RUNNING = "not updated, because it is running. Run sync again later";

const jobFile = (name) => join(JOBS, `${PREFIX}${name}.plist`);

export function syncJobs(tasks, script) {
  const hc = findProgram("hc");
  const loaded = loadedJobs();
  return tasks.map(({ name, task, hash }) => {
    const plist = jobPlist({ name, task, hash, script, hc });
    const before = readText(jobFile(name));
    if (before === plist && loaded.has(name)) return [name, "unchanged"];
    if (loaded.get(name)) return [name, RUNNING];
    if (loaded.has(name)) unload(name);
    writeText(jobFile(name), plist);
    launchctl("bootstrap", domain(), jobFile(name));
    return [name, before === null ? "added" : "updated"];
  });
}

export const isSynced = (name, hash) => Boolean(readText(jobFile(name))?.includes(hash));

export function jobError(name) {
  const [, node] = readText(jobFile(name))?.match(/<key>ProgramArguments<\/key>\n<array>\n<string>(.*)<\/string>/) ?? [];
  return node && !existsSync(unescapeXml(node)) ? "node was moved or removed. Run agent-schedule sync" : null;
}

export function startJob(name, hash) {
  const loaded = loadedJobs();
  if (loaded.get(name)) throw new Error("it is already running");
  if (!loaded.has(name) || !isSynced(name, hash)) {
    throw new Error("the task file is new or changed. Run agent-schedule sync first");
  }
  const error = jobError(name);
  if (error) throw new Error(error);
  launchctl("kickstart", `${domain()}/${PREFIX}${name}`);
}

export function removeJobsExcept(keep) {
  const loaded = loadedJobs();
  const files = unlessMissing(() => readdirSync(JOBS)) ?? [];
  const saved = files.filter((file) => file.startsWith(PREFIX) && file.endsWith(".plist")).map((file) => file.slice(PREFIX.length, -6));
  const extra = [...new Set([...saved, ...loaded.keys()])].filter((name) => !keep.includes(name)).sort();
  return extra.map((name) => {
    if (loaded.get(name)) return [name, "not removed, because it is running. Try again later"];
    unloadAndRemove(name, loaded);
    return [name, "removed"];
  });
}

export function removeJob(name) {
  const loaded = loadedJobs();
  if (loaded.get(name)) throw new Error("it is running. Try again later");
  unloadAndRemove(name, loaded);
}

function unloadAndRemove(name, loaded) {
  if (loaded.has(name)) unload(name);
  rmSync(jobFile(name), { force: true });
}

// The names of our loaded jobs, and whether each one is running. The lines of launchctl are "PID, last exit code, label".
function loadedJobs() {
  const jobs = launchctl("list").split("\n").map((line) => line.split("\t")).filter(([, , label]) => label?.startsWith(PREFIX));
  return new Map(jobs.map(([pid, , label]) => [label.slice(PREFIX.length), pid !== "-"]));
}

function unload(name) {
  launchctl("bootout", `${domain()}/${PREFIX}${name}`);
}

function domain() {
  return `gui/${process.getuid()}`;
}

function launchctl(...args) {
  const { error, status, stdout, stderr } = spawnSync("launchctl", args, { encoding: "utf8" });
  if (error) throw new Error(error.code === "ENOENT" ? "launchctl is missing. Schedules need macOS" : error.message);
  if (status !== 0) throw new Error(`launchctl ${args[0]}: ${stderr.trim() || `exit ${status}`}`);
  return stdout;
}

function findProgram(program) {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    const file = join(dir, program);
    try {
      accessSync(file, constants.X_OK);
      return file;
    } catch {}
  }
  throw new Error(`${program} is not on the PATH`);
}

// The arguments must end with "agent-schedule run <name>", because run-state.js finds the runner by them. So the hash is
// in the environment. The full paths are there because launchd's own PATH has neither node nor hc.
function jobPlist({ name, task, hash, script, hc }) {
  const times = startTimes(task);
  const values = {
    Label: `${PREFIX}${name}`,
    ProgramArguments: [stableNode(process.execPath), script, "run", name],
    EnvironmentVariables: { PATH: `${dirname(hc)}:${SYSTEM_PATH}`, AGENT_SCHEDULE_HASH: hash },
    ...(times ? { StartCalendarInterval: times } : {}),
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
${toXml(values)}
</plist>
`;
}

// Null for a paused or manual task: its job is there for "start", and has no time.
function startTimes({ enabled, schedule: { type, days, month, day, hour, minute } }) {
  if (!enabled || type === "manual") return null;
  if (type === "hourly") return [{ Minute: minute }];
  // Every year, because launchd has no field for it. The runner skips the other years.
  if (type === "once") return [{ Month: month, Day: day, Hour: hour, Minute: minute }];
  return days.map((day) => ({ Weekday: day, Hour: hour, Minute: minute }));
}

function toXml(value) {
  if (Array.isArray(value)) return `<array>\n${value.map(toXml).join("\n")}\n</array>`;
  if (typeof value === "number") return `<integer>${value}</integer>`;
  if (typeof value === "string") return `<string>${escapeXml(value)}</string>`;
  return `<dict>\n${Object.entries(value).map(([key, v]) => `<key>${key}</key>\n${toXml(v)}`).join("\n")}\n</dict>`;
}

function escapeXml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function unescapeXml(text) {
  return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}
