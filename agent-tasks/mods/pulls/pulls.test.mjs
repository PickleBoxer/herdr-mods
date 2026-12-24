// node --test agent-tasks/mods/pulls/pulls.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { TABS, ago, cut, facts, filtered, inTab, listed, message, shownPull } from "./pulls.js";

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
    ["Only 2 of your 73 open pull requests are read, and the filter only searches those.", "Only 1 of the 51 review requests are read, and the filter only searches those."]);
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

const pull = (more = {}) => ({ repo: "acme/shop", number: 42, title: "Export orders", url: "u42", author: "ann", branch: "export",
  draft: false, review: null, conflicts: false, checks: null, requested: false, ...more });

test("which tabs a pull request is in", () => {
  const tabs = (more) => TABS.map(([id]) => id).filter((id) => inTab(pull(more), id));
  assert.deepEqual(tabs(), ["all"]);
  assert.deepEqual(tabs({ checks: "failed" }), ["all", "needs"]);
  assert.deepEqual(tabs({ review: "CHANGES_REQUESTED", checks: "passed" }), ["all", "needs"]);
  assert.deepEqual(tabs({ conflicts: true }), ["all", "needs"]);
  assert.deepEqual(tabs({ review: "APPROVED", checks: "passed" }), ["all", "ready"]);
  for (const checks of [null, "running"]) assert.deepEqual(tabs({ review: "APPROVED", checks }), ["all"]);
  assert.deepEqual(tabs({ checks: "passed" }), ["all"]);
  // Approved and passing, but it can't be merged yet.
  assert.deepEqual(tabs({ review: "APPROVED", checks: "passed", conflicts: true }), ["all", "needs"]);
  assert.deepEqual(tabs({ review: "APPROVED", checks: "passed", draft: true }), ["all"]);
  // Someone else's: its problems and its merge are theirs.
  assert.deepEqual(tabs({ requested: true, checks: "failed", conflicts: true }), ["all", "reviews"]);
  assert.deepEqual(tabs({ requested: true, review: "APPROVED", checks: "passed" }), ["all", "reviews"]);
});

test("filters by tab and by words in the repo, number, title, author or branch", () => {
  const list = [pull(), pull({ number: 7, title: "Fix login", branch: "auth", requested: true, author: "bob" })];
  const numbers = (tab, text) => filtered(list, tab, text).map((x) => x.number);
  assert.deepEqual(numbers("all", ""), [42, 7]);
  assert.deepEqual(numbers("all", " ORDERS  shop#42 "), [42]);
  assert.deepEqual(numbers("all", "bob"), [7]);
  assert.deepEqual(numbers("all", "auth"), [7]);
  assert.deepEqual(numbers("reviews", "export"), []);
});

test("shows the picked pull request, else the first, and none when closed", () => {
  const list = [pull(), pull({ url: "u7" })];
  assert.equal(shownPull(list, "u7").url, "u7");
  assert.equal(shownPull(list, undefined).url, "u42");
  assert.equal(shownPull(list, "gone").url, "u42");
  assert.equal(shownPull(list, null), null);
  assert.equal(shownPull([], undefined), null);
});

test("what a row says about a pull request", () => {
  const texts = (more) => facts(pull(more)).map(([text]) => text);
  assert.deepEqual(texts(), []);
  assert.deepEqual(texts({ review: "REVIEW_REQUIRED" }), []);
  assert.deepEqual(texts({ draft: true, conflicts: true, review: "CHANGES_REQUESTED", checks: "failed" }), ["Draft", "Conflicts", "Changes requested", "Failed"]);
  assert.deepEqual(texts({ requested: true, review: "APPROVED", checks: "passed" }), ["Review for ann", "Approved", "Passed"]);
});
