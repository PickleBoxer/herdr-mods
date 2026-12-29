import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { stableNode } from "../../mods/scheduled-tasks/bin/node-path.js";

function setUp(t) {
  const brew = realpathSync(mkdtempSync(join(tmpdir(), "agent-schedule-")));
  t.after(() => rmSync(brew, { recursive: true }));
  mkdirSync(join(brew, "opt"));
  const install = (formula, version) => {
    const node = join(brew, "Cellar", formula, version, "bin/node");
    mkdirSync(dirname(node), { recursive: true });
    writeFileSync(node, "");
    return node;
  };
  const link = (formula, version) => symlinkSync(`../Cellar/${formula}/${version}`, join(brew, "opt", formula));
  return { brew, install, link };
}

test("a Homebrew node has a path that stays after an upgrade", (t) => {
  const { brew, install, link } = setUp(t);
  const node = install("node", "26.1.0"), old = install("node@24", "24.9.0_1");
  link("node", "26.1.0");
  link("node@24", "24.9.0_1");
  assert.equal(stableNode(node), join(brew, "opt/node/bin/node"));
  assert.equal(stableNode(old), join(brew, "opt/node@24/bin/node"));
});

test("keeps the path when Homebrew has no link to this version", (t) => {
  const { install, link } = setUp(t);
  const node = install("node", "26.1.0");
  assert.equal(stableNode(node), node);
  install("node", "26.2.0");
  link("node", "26.2.0");
  assert.equal(stableNode(node), node);
});

test("a node from fnm has the path of its default link, but only while that leads to it", (t) => {
  const { brew: fnm } = setUp(t);
  const folder = (version) => join(fnm, "node-versions", version, "installation");
  for (const version of ["v24.1.0", "v26.1.0"]) {
    mkdirSync(join(folder(version), "bin"), { recursive: true });
    writeFileSync(join(folder(version), "bin/node"), "");
  }
  mkdirSync(join(fnm, "aliases"));
  symlinkSync(folder("v24.1.0"), join(fnm, "aliases/default"));
  assert.equal(stableNode(join(folder("v24.1.0"), "bin/node")), join(fnm, "aliases/default/bin/node"));
  assert.equal(stableNode(join(folder("v26.1.0"), "bin/node")), join(folder("v26.1.0"), "bin/node"));
});

test("keeps any other path", () => {
  assert.equal(stableNode("/versions/v24.1.0/bin/node"), "/versions/v24.1.0/bin/node");
});
