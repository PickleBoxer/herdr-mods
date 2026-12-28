// A home folder with task files, a fake hc and a fake osascript, to run the real script in.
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
  const lines = (file) => existsSync(join(bin, file)) ? readFileSync(join(bin, file), "utf8").trim().split("\n") : [];
  return {
    home, tasks, state,
    writeTask(name, { fields = "", prompt = "/example" } = {}) {
      writeFileSync(join(tasks, `${name}.md`), `---\nfolder: ~/code\nschedule: manual\n${fields}\n---\n${prompt}\n`);
    },
    // The answers of hc, a list for each of its commands.
    fakeHc(answers) {
      writeFileSync(join(bin, "answers"), JSON.stringify(answers));
      program("hc", FAKE_HC);
    },
    hcCalls: () => lines("calls").map((line) => JSON.parse(line)),
    notifications: () => lines("notifications"),
    agentSchedule(...args) {
      const env = { HOME: home, PATH: bin, TZ: "UTC" };
      const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: "utf8", timeout: 20_000 });
      return { code: status, out: stdout.trim(), err: stderr.trim() };
    },
  };
}
