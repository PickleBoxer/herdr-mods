// Runs the "check" command of a task, which decides if the task should run.
//
//   runCheck    returns null when the command exits with 0, else why the run is skipped, with its last line of output

import { spawn } from "node:child_process";
import { userInfo } from "node:os";
import { clearTimeout, setTimeout } from "node:timers";

const LIMIT = 60_000;
const KEEP = 4096;

export function runCheck(command, folder, limit = LIMIT) {
  return new Promise((resolve, reject) => {
    // A login shell, because launchd's own PATH misses Homebrew. Then a check also works the same by hand and on schedule.
    const shell = userInfo().shell || "/bin/sh";
    // Detached gives it a process group, so that everything it started can be stopped too.
    const child = spawn(shell, ["-l", "-c", command], { cwd: folder, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "", late = false;
    const timer = setTimeout(() => {
      late = true;
      killGroup(child.pid);
    }, limit);
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8").on("data", (text) => { output = (output + text).slice(-KEEP); });
    }
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (late) return resolve(`check took over ${limit / 1000} seconds`);
      if (code === 0) return resolve(null);
      const line = output.trim().split("\n").at(-1).trim();
      resolve(`check failed with ${signal ?? `exit code ${code}`}${line ? `: ${line}` : ""}`);
    });
  });
}

function killGroup(pid) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (e) {
    // It ended just now.
    if (e.code !== "ESRCH") throw e;
  }
}
