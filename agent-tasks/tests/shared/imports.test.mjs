// Checks the import rules of the agent-tasks mod. The rules are in AGENTS.md.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";

const MOD = resolve(import.meta.dirname, "../../mods/agent-tasks");
const files = readdirSync(MOD, { recursive: true }).filter((f) => /\.m?js$/.test(f)).map((f) => join(MOD, f));
const name = (file) => relative(MOD, file);
const folder = (file) => name(file).split("/")[0];
const isPath = (spec) => /^[./]/.test(spec);

// import and export ... from, also over several lines, then import("...").
const STATIC = /(?:^|;)[ \t]*(?:import|export)\s*(?:[\w$\s,*]*(?:\{[^}]*\})?\s*from\s*)?(["'])(.+?)\1/gm;
const DYNAMIC = /\bimport\s*\(\s*(["'`])(.+?)\1/g;
const specifiers = (code) => [STATIC, DYNAMIC].flatMap((re) => [...code.matchAll(re)].map((m) => m[2]));
const importsOf = (file) => specifiers(readFileSync(file, "utf8"));

const allowed = (from, to) => to === from || to === "shared"
  || from === "settings" && to === "pulls" || from === "main.js" && to !== "..";

// The chains of imports from a file to each module that node cannot load.
function unloadable(file, seen = new Set()) {
  if (seen.has(file)) return [];
  seen.add(file);
  return importsOf(file).flatMap((spec) => {
    const target = isPath(spec) && resolve(dirname(file), spec);
    if (target ? !existsSync(target) : !isBuiltin(spec)) return [`${name(file)} imports "${spec}"`];
    return target ? unloadable(target, seen).map((chain) => `${name(file)} imports "${spec}", ${chain}`) : [];
  });
}

test("finds every form of import", () => {
  assert.deepEqual(specifiers(`import a, {
  b, // (the "b")
} from "1";
import * as c from '2'; import "3";
export * from "4";
export {
  d,
} from "5";
export const e = "no";
// import f from "no";
const g = await import(
  "6"
);`), ["1", "2", "3", "4", "5", "6"]);
});

test("a view imports only from itself and shared/", () => {
  assert.ok(files.length, `no files in ${MOD}`);
  const wrong = files.flatMap((file) => importsOf(file)
    .filter((spec) => isPath(spec) && !allowed(folder(file), folder(resolve(dirname(file), spec))))
    .map((spec) => `${name(file)} imports "${spec}". Move the code that both need to shared/.`));
  assert.ok(!wrong.length, `\n${wrong.join("\n")}`);
});

test('a file marked "No Herdr imports" loads no Herdr module', () => {
  const marked = files.filter((f) => readFileSync(f, "utf8").replace(/\n\/\/ */g, " ").includes("No Herdr imports"));
  assert.ok(marked.length, `no marked files in ${MOD}`);
  const wrong = marked.flatMap((file) => unloadable(file)
    .map((chain) => `${chain}, which node cannot load. Move the code that needs it to a file without the "No Herdr imports" comment.`));
  assert.ok(!wrong.length, `\n${wrong.join("\n")}`);
});
