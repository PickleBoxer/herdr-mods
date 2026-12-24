// node --test agent-tasks/tests/pulls/pulls.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { TABS, cut, filtered, inRepos, inTab, listed, message, nameOf, shownPull, states, status } from "../../mods/agent-tasks/pulls/pulls.js";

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
    ["Only 2 of your 73 open pull requests in all repos are read, so some can be missing here.", "Only 1 of the 51 review requests in all repos are read, so some can be missing here."]);
});

test("says why the list is empty, but an error shows on its own", () => {
  const some = data(half([]), half([3]));
  assert.equal(message(null, ["acme/shop"]), "Loading pull requests…");
  assert.equal(message(data(half([]), half([])), undefined), "No open pull requests or review requests in this repo");
  assert.equal(message(some, undefined), "Loading pull requests…"); // The folder's repos aren't read yet.
  assert.equal(message(some, null), "Cannot read this folder's repos");
  assert.equal(message(some, []), "No repo with a remote in this folder");
  assert.equal(message(some, ["acme/shop"]), "No open pull requests or review requests in this repo");
  assert.equal(message(data(half([]), half([]), "offline"), ["acme/shop"]), null);
});

test("only the pull requests of these repos, also when a repo is only the fork they come from", () => {
  const list = [pull({ repo: "Acme/Shop", source: "me/shop" }), pull({ repo: "acme/other", source: null, number: 7 })];
  const numbers = (repos) => inRepos(list, repos).map((x) => x.number);
  assert.deepEqual(numbers(["acme/shop"]), [42]);
  assert.deepEqual(numbers(["me/shop"]), [42]);
  assert.deepEqual(numbers(["acme/shop", "acme/other"]), [42, 7]);
  assert.deepEqual(numbers([]), []);
  assert.deepEqual(numbers(undefined), []);
  const [, other] = list.map((x, i) => Object.assign(x, { url: `u-${i}` }));
  assert.deepEqual(inRepos(list, ["acme/shop"], other.url).map((x) => x.number), [42, 7], "and the one that a link asked for");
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

test("a row names the repo only when the panel has several", () => {
  const one = pull(), other = pull({ repo: "acme/api", number: 7 });
  assert.equal(nameOf(one, [one, pull({ number: 7 })]), "#42");
  assert.equal(nameOf(one, [one, other]), "shop#42");
});

test("a row has one status: the first problem, else what the pull request waits for", () => {
  const text = (more) => status(pull(more))[0];
  assert.equal(text({ checks: "failed" }), "Checks failed");
  assert.equal(text({ review: "CHANGES_REQUESTED", conflicts: true, checks: "passed" }), "Changes requested +1");
  assert.equal(text({ draft: true, conflicts: true, review: "CHANGES_REQUESTED", checks: "failed" }), "Checks failed +2");
  assert.equal(text({ draft: true, checks: "running" }), "Draft");
  assert.equal(text({ review: "APPROVED", checks: "passed" }), "Ready to merge");
  assert.equal(text({ review: "APPROVED", checks: "running" }), "Checks running");
  assert.equal(text({ review: "APPROVED" }), "Approved");
  assert.equal(text({ review: "REVIEW_REQUIRED", checks: "passed" }), "Waiting for review");
  // The repo doesn't require a review.
  assert.equal(text({ checks: "passed" }), "Checks passed");
  assert.equal(text(), "No review");
  // Someone else's: its problems are theirs.
  assert.equal(text({ requested: true, checks: "failed", conflicts: true }), "Review");
});

test("the footer has every state", () => {
  const texts = (more) => states(pull(more)).map(({ text }) => text);
  assert.deepEqual(texts(), ["No review"]);
  assert.deepEqual(texts({ checks: "failed", review: "CHANGES_REQUESTED", conflicts: true }), ["Checks failed", "Changes requested", "Conflicts"]);
  assert.deepEqual(texts({ checks: "running", review: "REVIEW_REQUIRED" }), ["Checks running", "Waiting for review"]);
  assert.deepEqual(texts({ checks: "passed", review: "REVIEW_REQUIRED", draft: true }), ["Checks passed", "Draft"]);
  assert.deepEqual(texts({ review: "APPROVED", draft: true }), ["Draft", "Approved"]);
  assert.deepEqual(texts({ requested: true, review: "REVIEW_REQUIRED", checks: "passed" }), ["Checks passed", "Review for ann"]);
  assert.deepEqual(texts({ requested: true, review: "APPROVED" }), ["Review for ann", "Approved"]);
});
