import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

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

const status = (status, turn = 1) => ({ ended: true, reason: "status", status, turn });
const DONE = status("done");

// Runs a task against a fake hc. Without a "wait" answer, Claude is done at once.
function runTask(t, { fields = "", prompt = "/example", ls = [], run = { address: "t1" }, wait = [DONE], hc = true } = {}) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "agent-schedule-")));
  t.after(() => rmSync(home, { recursive: true }));
  const bin = join(home, "bin"), tasks = join(home, ".config/agent-schedule/tasks");
  for (const dir of [bin, tasks, join(home, "code")]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ projects: { [home]: { hasTrustDialogAccepted: true } } }));
  writeFileSync(join(tasks, "example.md"), `---\nfolder: ~/code\nschedule: manual\n${fields}\n---\n${prompt}\n`);
  writeFileSync(join(bin, "answers"), JSON.stringify({ ls: [{ terminals: ls }], run: [run], wait }));
  if (hc) {
    writeFileSync(join(bin, "hc"), FAKE_HC);
    chmodSync(join(bin, "hc"), 0o755);
  }
  const result = spawnSync(process.execPath, [SCRIPT, "run", "example"], { env: { HOME: home, PATH: bin }, encoding: "utf8", timeout: 20_000 });
  const log = join(bin, "calls");
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
  return { home, code: result.status, out: result.stdout.trim(), err: result.stderr.trim(), calls, commands: calls.map(([c, a]) => c === "kill" || c === "rm" ? `${c} ${a}` : c) };
}

test("starts Claude in the folder, with the permissions and denied tools", (t) => {
  const { home, code, out, calls } = runTask(t, { fields: "permissions: auto\ndeny: [Write, Bash(git push:*)]", prompt: "-- two\nlines" });
  const args = calls.find(([command]) => command === "run");
  const session = args[args.indexOf("--session-id") + 1];
  assert.match(session, /^[0-9a-f-]{36}$/);
  assert.deepEqual(args, ["run", "--bg", "--no-parent", "--name", "example", "--label", "agent-schedule=example", "--cwd", join(home, "code"), "--json",
    "--", "claude", "--session-id", session, "--permission-mode", "auto", "--disallowedTools", "Write", "Bash(git push:*)", "--", "-- two\nlines"]);
  assert.equal(code, 0);
  assert.equal(out, `example: started in terminal t1, Claude session ${session}\nexample: finished`);
});

test("without permissions and deny, Claude's own settings apply", (t) => {
  const args = runTask(t).calls.find(([command]) => command === "run").join(" ");
  assert.doesNotMatch(args, /--permission-mode|--disallowedTools/);
});

test("waits while Claude starts, works for long and needs the user", (t) => {
  const timeout = { ended: false, reason: "timeout", status: "working", turn: 0 };
  const { code, out, commands } = runTask(t, { wait: [status("idle", 0), timeout, timeout, status("blocked", 0), status("blocked", 0), timeout, DONE] });
  assert.equal(code, 0);
  assert.equal(commands.filter((c) => c === "wait").length, 7);
  assert.match(out, /^example: started .*\nexample: needs you\nexample: finished$/);
});

test("an interrupted turn ends the run", (t) => {
  assert.match(runTask(t, { wait: [status("idle", 1)] }).out, /finished$/);
});

test("closes the last run's terminals first", (t) => {
  const ls = [{ address: "t7", state: "live", status: "done" }, { address: "t8", state: "finished", status: null }];
  assert.deepEqual(runTask(t, { ls }).commands, ["ls", "kill t7", "rm t7", "rm t8", "run", "wait"]);
});

test("skips the run while the last one works or waits for the user", (t) => {
  for (const status of ["working", "blocked"]) {
    const { code, out, commands } = runTask(t, { ls: [{ address: "t6", state: "finished", status: null }, { address: "t7", state: "live", status }] });
    assert.deepEqual([code, out, commands], [0, "example: skipped: the last run still works", ["ls"]]);
  }
});

test("says why a run failed", (t) => {
  const failure = (options) => { const { code, err } = runTask(t, options); return [code, err]; };
  assert.deepEqual(failure({ wait: [status("error")] }), [1, "example: failed: Claude stopped with an error"]);
  assert.deepEqual(failure({ wait: [{ ended: true, reason: "exit", status: null, turn: 0 }] }), [1, "example: failed: the terminal closed before Claude was done"]);
  assert.deepEqual(failure({ run: { error: "name taken" } }), [1, "example: failed: hc run: name taken"]);
  assert.deepEqual(failure({ hc: false }), [1, "example: failed: hc is not on the PATH"]);
});

test("does not start a broken task, or one with a field that run does not support yet", (t) => {
  for (const [fields, error] of [["denny: [Write]", "denny: unknown field"], ["check: true", "check: run does not support this yet"],
    ["max_late: 3h", "max_late: run does not support this yet"]]) {
    const { code, err, calls } = runTask(t, { fields });
    assert.deepEqual([code, err, calls], [1, `example: ${error}`, []]);
  }
});
