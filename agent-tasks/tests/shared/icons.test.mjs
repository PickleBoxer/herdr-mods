import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { states } from "../../mods/agent-tasks/pulls/list.js";
import { iconPath } from "../../mods/agent-tasks/shared/icons.js";

const OWN = resolve(import.meta.dirname, "../..");
const HERDR = join(homedir(), ".config/herdr-app");
const missing = (names, folder, prefix) => names.map(iconPath).filter((path) => path.startsWith(prefix) && !existsSync(join(folder, path)));

const pull = { requested: false, author: "ann", draft: false, review: null, unresolved: 0, conflicts: false, checks: null };
const names = [{ checks: "failed" }, { checks: "running" }, { checks: "passed" }, { requested: true }, { draft: true },
  { review: "APPROVED" }, { review: "CHANGES_REQUESTED" }, { unresolved: 1 }, { conflicts: true }]
  .flatMap((more) => states({ ...pull, ...more })).map((x) => x.icon);

test("the chip of unresolved comments has an icon of this mod", () => {
  assert.equal(iconPath("comment"), "mods/agent-tasks/icons/comment.svg");
  assert.deepEqual(missing(names, OWN, "mods/agent-tasks/"), []);
});

test("Herdr has the other icons of a pull request's chips", { skip: !existsSync(join(HERDR, "mods/workspace-chrome")) }, () => {
  assert.deepEqual(missing(names, HERDR, "mods/workspace-chrome/"), []);
});
