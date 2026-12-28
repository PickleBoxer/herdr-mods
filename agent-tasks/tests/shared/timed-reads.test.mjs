import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers";
import { TimedReads } from "../../mods/agent-tasks/shared/timed-reads.js";

const settle = () => new Promise((resolve) => setImmediate(resolve));

// Each read waits until answer() or fail() ends it.
function start(t, first) {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const reads = new TimedReads(500, first), waiting = [], lasts = [], failed = [];
  const cx = { spawn: (f) => { f(cx).catch((e) => failed.push(e.message)); } };
  let done = 0;
  const read = (key, now) => reads.read(cx, key, (last) => { lasts.push(last); return new Promise((resolve, reject) => waiting.push({ resolve, reject })); },
    () => done++, now);
  return { reads, read, lasts, failed, done: () => done, answer: async (x) => { waiting.shift().resolve(x); await settle(); },
    fail: async (e) => { waiting.shift().reject(e); await settle(); } };
}

test("reads again only when it is due or asked to, and never twice at once", async (t) => {
  const { reads, read, lasts, done, answer } = start(t);
  assert.equal(read("a"), true);
  assert.deepEqual([read("a"), read("a", true), reads.isRunning()], [false, false, true]);
  await answer(1);
  assert.deepEqual([reads.value("a"), reads.isRunning(), done()], [1, false, 1]);
  t.mock.timers.tick(499);
  assert.equal(read("a"), false);
  assert.equal(read("a", true), true);
  await answer(2);
  t.mock.timers.tick(500);
  assert.equal(read("a"), true);
  assert.deepEqual([lasts, reads.value("a")], [[null, 1, 2], 2]);
});

test("keeps each key apart, with a first value until its answer", async (t) => {
  const { reads, read, answer } = start(t, "none");
  read("a");
  read("b");
  await answer(1);
  assert.deepEqual([...reads.values()], [["a", 1], ["b", "none"]]);
  assert.deepEqual([reads.value("c"), reads.isRunning()], ["none", true]);
});

test("keeps the last value after an error, and can read again", async (t) => {
  const { reads, read, failed, done, answer, fail } = start(t);
  read("a");
  await answer(1);
  read("a", true);
  await fail(new Error("no"));
  assert.deepEqual([failed, reads.value("a"), reads.isRunning(), done()], [["no"], 1, false, 1]);
  assert.equal(read("a", true), true);
});
