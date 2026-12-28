// Keeps the last status and the past runs of each task, in ~/.local/state/agent-schedule/:
//   <name>.json             the current or last run
//   <name>.history.jsonl    the last 50 runs that ended or were skipped, the newest last
//
// A run is { status, reason, started, ended, terminal, session, pid }. Status is "running", "finished", "skipped" or
// "failed". The times are ISO strings, and pid is the runner's process, only while it runs.
//
//   lastRun         the current or last run, or null. It is "failed" when its runner died
//   pastRuns        all known runs, the newest first
//   saveRun         writes the task's status, and also its history when the run ended
//   addToHistory    for a run that is skipped while the last one works, because the status file belongs to that one
//   isRunning       whether the task's runner is alive

import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { readText, writeText } from "./files.js";

const STATE = join(homedir(), ".local/state/agent-schedule");
const KEEP = 50;

const statusFile = (name) => join(STATE, `${name}.json`);
const historyFile = (name) => join(STATE, `${name}.history.jsonl`);

function readStatus(name) {
  const text = readText(statusFile(name));
  return text === null ? null : JSON.parse(text);
}

const readHistory = (name) => (readText(historyFile(name)) ?? "").split("\n").filter(Boolean).map((line) => JSON.parse(line));

// Compares the command too, because another process can have the ID after a restart of the Mac.
function isRunner(pid, name) {
  const { error, stdout } = spawnSync("/bin/ps", ["-ww", "-o", "command=", "-p", String(pid)], { encoding: "utf8" });
  if (error) throw error;
  return stdout.trim().endsWith(`agent-schedule run ${name}`);
}

export function isRunning(name) {
  const run = readStatus(name);
  return run?.status === "running" && isRunner(run.pid, name);
}

export function lastRun(name) {
  const run = readStatus(name);
  if (run?.status !== "running" || isRunner(run.pid, name)) return run;
  return { ...run, status: "failed", reason: "the runner stopped before Claude was done", pid: null };
}

export function pastRuns(name) {
  const history = readHistory(name).reverse();
  // Until the next run, the history does not have a run whose runner died.
  return readStatus(name)?.status === "running" ? [lastRun(name), ...history] : history;
}

export function saveRun(name, run) {
  const before = lastRun(name);
  // The last runner died, so it could not add its run.
  if (before?.status === "failed" && readStatus(name).status === "running") addToHistory(name, before);
  if (run.status !== "running") addToHistory(name, run);
  writeText(statusFile(name), `${JSON.stringify(run)}\n`);
}

export function addToHistory(name, run) {
  const runs = [...readHistory(name), run].slice(-KEEP);
  writeText(historyFile(name), runs.map((r) => `${JSON.stringify(r)}\n`).join(""));
}
