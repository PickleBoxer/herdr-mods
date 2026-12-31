// Runs one task in a Herdr terminal, and waits until Claude is done.
//
//   runTask    calls onStart({ terminal, session }), then onStatus("needs you") when Claude waits for the user and
//              onStatus("running") when it goes on. Returns { status, reason }. Status is
//              "finished", "skipped" or "failed", and reason is null when it finished. The terminal stays open until
//              the task's next run
//   relabelTerminals    gives the terminals of a renamed task its new name, so that its next run closes them

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

// Marks the terminals of a task. Another terminal can have the task's name, and must not be closed.
const LABEL = "agent-schedule";
const PAUSE = 1000;
const BLOCKED_PAUSE = 3000;
const START_LIMIT = 60_000;

export async function runTask(name, task, { onStart, onStatus }) {
  try {
    if (!closeLastRun(name)) return { status: "skipped", reason: "the last run still works" };
    const session = randomUUID();
    const { address } = hc("run", "--bg", "--no-parent", "--name", name, "--label", `${LABEL}=${name}`, "--cwd", task.folder,
      "--", "claude", ...claudeArgs(task, session));
    onStart({ terminal: address, session });
    return await waitForAgent(address, onStatus);
  } catch (e) {
    return { status: "failed", reason: e.message };
  }
}

// The -- keeps --disallowedTools, which takes a list, from reading the prompt as a tool.
function claudeArgs({ permissions, model, deny, prompt }, session) {
  return ["--session-id", session, ...(permissions ? ["--permission-mode", permissions] : []),
    ...(model ? ["--model", model] : []), ...(deny ? ["--disallowedTools", ...deny] : []), "--", prompt];
}

// Without Herdr's core there is no terminal to close later, so an error doesn't matter.
export function relabelTerminals(name, next) {
  try {
    for (const { address } of hc("ls", "--all", "--label", `${LABEL}=${name}`).terminals) hc("label", address, `${LABEL}=${next}`);
  } catch {}
}

// Returns false, and closes nothing, when the last run still works or waits for the user.
function closeLastRun(name) {
  const { terminals } = hc("ls", "--all", "--label", `${LABEL}=${name}`);
  if (terminals.some((t) => t.state === "live" && ["working", "blocked"].includes(t.status))) return false;
  for (const { address, state } of terminals) {
    if (state === "live") hc("kill", address);
    hc("rm", address);
  }
  return true;
}

// hc wait also returns when its own time is up, and at once while Claude starts or waits for the user.
async function waitForAgent(address, onStatus) {
  const started = Date.now();
  let blocked = false;
  for (;;) {
    // A short wait after a question, to see soon that Claude goes on.
    const { ended, reason, status, turn } = hc("wait", address, ...(blocked ? ["--timeout", "2"] : []));
    if (reason === "exit") return { status: "failed", reason: "the terminal closed before Claude was done" };
    if (status === "error") return { status: "failed", reason: "Claude stopped with an error" };
    if (status === "done" || (status === "idle" && turn > 0)) return { status: "finished", reason: null };
    if (status === "idle" && Date.now() - started > START_LIMIT) return { status: "failed", reason: "Claude did not start on the prompt" };
    if (blocked !== (status === "blocked")) {
      blocked = !blocked;
      onStatus(blocked ? "needs you" : "running");
    }
    if (ended) await sleep(blocked ? BLOCKED_PAUSE : PAUSE);
  }
}

function hc(...args) {
  const at = args.includes("--") ? args.indexOf("--") : args.length;
  const { error, status, stdout, stderr } = spawnSync("hc", args.toSpliced(at, 0, "--json"), { encoding: "utf8" });
  if (error) throw new Error(error.code === "ENOENT" ? "hc is not on the PATH" : error.message);
  if (status !== 0) throw new Error(`hc ${args[0]}: ${errorMessage(stderr) || `exit ${status}`}`);
  return JSON.parse(stdout);
}

function errorMessage(stderr) {
  try {
    return JSON.parse(stderr).error.message;
  } catch {
    return stderr.trim();
  }
}
