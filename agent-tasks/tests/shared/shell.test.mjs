import assert from "node:assert/strict";
import { test } from "node:test";
import { errorOf, failedRun, lastErrorOf } from "../../mods/agent-tasks/shared/shell.js";

test("a failed program gives its error, else its exit code", () => {
  const noisy = { code: 1, stderr: "direnv: loading .envrc\nno network\n" };
  assert.equal(errorOf(noisy), "direnv: loading .envrc\nno network");
  assert.equal(lastErrorOf(noisy), "no network");
  assert.deepEqual([errorOf, lastErrorOf].map((f) => f({ code: 2, stderr: " \n" })), ["exit code 2", "exit code 2"]);
  assert.equal(errorOf(failedRun(new Error("timed out"))), "Error: timed out");
});
