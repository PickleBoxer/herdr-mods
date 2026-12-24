// node --test agent-tasks/mods/pulls/pulls.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, cut, listed, message } from "./pulls.js";

const half = (numbers, count = numbers.length) => ({ pulls: numbers.map((number) => ({ number })), count });
const data = (mine, reviews, error = null) => ({ mine, reviews, error, at: 1 });

test("lists your own pull requests, then the ones that request your review", () => {
  assert.deepEqual(listed(data(half([1, 2]), half([3]))), [
    { number: 1, requested: false }, { number: 2, requested: false }, { number: 3, requested: true }]);
  assert.deepEqual(listed(null), []);
});

test("says when a search has more results than were read", () => {
  assert.deepEqual(cut(data(half([1]), half([2]))), []);
  assert.deepEqual(cut(null), []);
  assert.deepEqual(cut(data(half([1, 2], 73), half([3], 51))),
    ["Only 2 of your 73 open pull requests are read.", "Only 1 of the 51 review requests are read."]);
});

test("says why the list is empty, but an error shows on its own", () => {
  assert.equal(message(null), "Loading pull requests…");
  assert.equal(message(data(half([]), half([]))), "No open pull requests or review requests");
  assert.equal(message(data(half([]), half([]), "offline")), null);
  assert.equal(message(data(half([]), half([3]))), null);
});

test("how long ago the pull requests were read", () => {
  const now = 100 * 3600_000, minutes = (n) => ago(now - n * 60_000, now);
  assert.deepEqual([minutes(0), minutes(5), minutes(125)], ["just now", "5m ago", "2h ago"]);
});
