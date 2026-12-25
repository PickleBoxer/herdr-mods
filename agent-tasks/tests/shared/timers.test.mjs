import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

const MOD = resolve(import.meta.dirname, "../../mods/agent-tasks");
const HELPER = join("shared", "herdr.js");

test("only shared/herdr.js uses cx.timer", () => {
  const files = readdirSync(MOD, { recursive: true }).filter((f) => /\.m?js$/.test(f) && f !== HELPER);
  assert.ok(files.length, `no files in ${MOD}`);
  const wrong = files.flatMap((file) => readFileSync(join(MOD, file), "utf8").split("\n")
    .flatMap((line, i) => /\bcx\s*\.\s*timer\b/.test(line) ? [`${file}:${i + 1} uses cx.timer. Use everyWhileVisible() from shared/herdr.js.`] : []));
  assert.ok(!wrong.length, `\n${wrong.join("\n")}`);
});
