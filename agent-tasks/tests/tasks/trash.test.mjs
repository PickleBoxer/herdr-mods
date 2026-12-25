// node --test agent-tasks/tests/tasks/trash.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { TRASH } from "../../mods/agent-tasks/tasks/trash.js";

test("moves a folder with the trash command there is, and never deletes it", (t) => {
  const base = mkdtempSync(join(tmpdir(), "agent trash "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const folder = join(base, "a task");
  mkdirSync(folder);
  // Stubs that print their arguments, so the test doesn't touch the real Trash.
  const bin = (name, ...commands) => {
    mkdirSync(join(base, name));
    for (const c of commands) {
      writeFileSync(join(base, name, c), `#!/bin/sh\nprintf '%s|' ${c} "$@"`);
      chmodSync(join(base, name, c), 0o755);
    }
    return spawnSync("/bin/sh", ["-c", TRASH, "sh", folder], { env: { PATH: join(base, name) }, encoding: "utf8" });
  };
  assert.equal(bin("mac", "trash", "gio").stdout, `trash|${folder}|`);
  assert.equal(bin("linux", "gio").stdout, `gio|trash|${folder}|`);
  const none = bin("none");
  assert.equal(none.status, 1);
  assert.match(none.stderr, /Needs the trash or gio command/);
  assert.ok(existsSync(folder));
});
