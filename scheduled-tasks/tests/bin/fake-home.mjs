// A home folder with task files, and fakes of hc, osascript and launchctl, to run the real script in.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(import.meta.dirname, "../../mods/scheduled-tasks/bin/agent-schedule");

// Logs its arguments, and gives the next answer for its command: JSON for stdout, or { error } to fail.
const FAKE_HC = `#!${process.execPath}
const fs = require("node:fs"), dir = __dirname, args = process.argv.slice(2);
fs.appendFileSync(dir + "/calls", JSON.stringify(args) + "\\n");
const answers = JSON.parse(fs.readFileSync(dir + "/answers", "utf8"));
const answer = answers[args[0]]?.shift() ?? {};
fs.writeFileSync(dir + "/answers", JSON.stringify(answers));
if (answer.error) { console.error(JSON.stringify({ error: { message: answer.error } })); process.exit(1); }
console.log(JSON.stringify(answer));
`;

const FAKE_OSASCRIPT = `#!${process.execPath}
require("node:fs").appendFileSync(__dirname + "/notifications", process.argv.slice(4).join(": ") + "\\n");
`;

// Keeps its loaded jobs in the file "jobs", as { label: process ID or "-" }.
const FAKE_LAUNCHCTL = `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path"), [command, target, plist] = process.argv.slice(2);
const file = __dirname + "/jobs", jobs = JSON.parse(fs.readFileSync(file, "utf8"));
const label = command === "bootstrap" ? path.basename(plist, ".plist") : path.basename(target ?? "");
if (command === "list") console.log(["PID\\tStatus\\tLabel", ...Object.entries(jobs).map(([l, pid]) => pid + "\\t0\\t" + l)].join("\\n"));
else if ((command === "bootstrap") === (label in jobs)) { console.error("wrong " + command); process.exit(5); }
else if (command === "bootstrap") jobs[label] = "-";
else if (command === "kickstart") fs.appendFileSync(__dirname + "/started", label + "\\n");
else delete jobs[label];
fs.writeFileSync(file, JSON.stringify(jobs));
`;

export function fakeHome(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "agent-schedule-")));
  t.after(() => rmSync(home, { recursive: true }));
  const bin = join(home, "bin"), tasks = join(home, ".config/agent-schedule/tasks"), state = join(home, ".local/state/agent-schedule");
  for (const dir of [bin, tasks, state, join(home, "code")]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ projects: { [home]: { hasTrustDialogAccepted: true } } }));
  const program = (name, code) => {
    writeFileSync(join(bin, name), code);
    chmodSync(join(bin, name), 0o755);
  };
  program("osascript", FAKE_OSASCRIPT);
  program("launchctl", FAKE_LAUNCHCTL);
  writeFileSync(join(bin, "jobs"), "{}");
  const lines = (file) => existsSync(join(bin, file)) ? readFileSync(join(bin, file), "utf8").trim().split("\n") : [];
  return {
    home, tasks, state,
    writeTask(name, { schedule = "manual", fields = "", prompt = "/example" } = {}) {
      writeFileSync(join(tasks, `${name}.md`), `---\nfolder: ~/code\nschedule: ${schedule}\n${fields}\n---\n${prompt}\n`);
    },
    // The answers of hc, a list for each of its commands.
    fakeHc(answers) {
      writeFileSync(join(bin, "answers"), JSON.stringify(answers));
      program("hc", FAKE_HC);
    },
    hcCalls: () => lines("calls").map((line) => JSON.parse(line)),
    notifications: () => lines("notifications"),
    startedJobs: () => lines("started"),
    loadedJobs: () => JSON.parse(readFileSync(join(bin, "jobs"), "utf8")),
    setJobs: (jobs) => writeFileSync(join(bin, "jobs"), JSON.stringify(jobs)),
    // As when the node of the last sync was uninstalled.
    removeNodeOf(name) {
      const file = join(home, "Library/LaunchAgents", `dev.agent-schedule.${name}.plist`);
      writeFileSync(file, readFileSync(file, "utf8").replace(/(ProgramArguments<\/key>\n<array>\n<string>).*(?=<)/, "$1/gone/node"));
    },
    agentSchedule: (...args) => start(args),
    // As the launchd job does it, with the hash from the last sync.
    scheduledRun: (name, hash) => start(["run", name], { AGENT_SCHEDULE_HASH: hash }),
  };

  function start(args, extra) {
    // The fakes come first, then the system folders, as in the PATH of a launchd job.
    const env = { HOME: home, PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, TZ: "UTC", ...extra };
    const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: "utf8", timeout: 20_000 });
    return { code: status, out: stdout.trim(), err: stderr.trim() };
  }
}
