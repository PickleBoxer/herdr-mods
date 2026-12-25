// node --test agent-tasks/tests/shared/pulls.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkoutOf } from "../../mods/agent-tasks/pulls/checkouts.js";
import { hasBranch, listed, pullId, status, wantsPr } from "../../mods/agent-tasks/shared/pulls.js";

const pull = (more = {}) => ({ repo: "acme/shop", source: "acme/shop", number: 42, branch: "export",
  draft: false, review: null, conflicts: false, checks: null, requested: false, ...more });
const checkout = (branch, upstream = null, remotes = ["acme/shop"]) =>
  ({ path: `/r/${branch}`, branch, from: "/r", remotes, upstream: upstream && { repo: upstream[0], ref: upstream[1] } });
const matches = (c, more) => checkoutOf(pull(more), [c]) === c && hasBranch(c, pull(more));

test("a checkout has a pull request's branch when it is the same branch of the same repo", () => {
  assert.equal(matches(checkout("export", ["acme/shop", "refs/heads/export"])), true);
  assert.equal(matches(checkout("export", ["acme/shop", "refs/heads/export"]), { source: "Acme/Shop" }), true);
  assert.equal(matches(checkout("export")), true); // Never pushed with -u.
  assert.equal(matches(checkout("export", ["acme/shop", "refs/heads/main"])), true); // Made from origin/main.
  assert.equal(matches(checkout("export"), { repo: "other/app", source: "other/app" }), false);
  assert.equal(matches(checkout("other")), false);
  // Made from the pull request's branch, but for other work.
  assert.equal(matches(checkout("export-2", ["acme/shop", "refs/heads/export"])), false);
});

test("pull requests from forks", () => {
  const fork = { source: "me/shop" }, both = ["acme/shop", "me/shop"];
  assert.equal(matches(checkout("export", ["me/shop", "refs/heads/export"], both), fork), true);
  assert.equal(matches(checkout("export", null, both), fork), true);
  // The same name in the main repo is another branch.
  assert.equal(matches(checkout("export", ["acme/shop", "refs/heads/export"], both), fork), false);
  assert.equal(matches(checkout("main", ["acme/shop", "refs/heads/main"]), { source: "stranger/shop", branch: "main" }), false);
  assert.equal(matches(checkout("export"), { source: "stranger/shop" }), false);
  // As "gh pr checkout" sets them up: the fork's address, or the pull request itself.
  assert.equal(matches(checkout("stranger/main", ["stranger/shop", "refs/heads/main"]), { source: "stranger/shop", branch: "main" }), true);
  assert.equal(matches(checkout("anything", ["acme/shop", "refs/pull/42/head"]), { source: "stranger/shop" }), true);
  assert.equal(matches(checkout("export", ["acme/shop", "refs/pull/7/head"])), false);
  // The fork was deleted.
  assert.equal(matches(checkout("export"), { source: null }), false);
  assert.equal(matches(checkout("export", ["acme/shop", "refs/pull/42/head"]), { source: null }), true);
});

test("a detached checkout has no pull request's branch", () => {
  assert.equal(hasBranch(checkout(null), pull()), false);
  assert.equal(checkoutOf(pull(), [checkout(null), checkout("other")]), null);
});

test("a pull request's identity, from its address", () => {
  assert.equal(pullId("https://github.com/Acme/Shop/pull/42"), "acme/shop#42");
  assert.equal(pullId("https://github.com/acme/shop/pull/42/files"), "acme/shop#42");
  assert.equal(pullId("https://github.com/acme/shop"), null);
});

const half = (numbers, count = numbers.length) => ({ pulls: numbers.map((number) => ({ number })), count });
const data = (mine, reviews, error = null) => ({ mine, reviews, error, at: 1 });

test("lists your own pull requests, then the ones that request your review", () => {
  assert.deepEqual(listed(data(half([1, 2]), half([3]))), [
    { number: 1, requested: false }, { number: 2, requested: false }, { number: 3, requested: true }]);
  assert.deepEqual(listed(null), []);
});

test("pull requests are read for every branch but the main one", () => {
  assert.equal(wantsPr({ branch: "feat/export" }), true);
  assert.equal(wantsPr({ branch: "main" }), false);
  assert.equal(wantsPr({ branch: null }), false);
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
