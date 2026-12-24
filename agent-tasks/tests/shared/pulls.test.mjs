// node --test agent-tasks/tests/shared/pulls.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkoutOf, hasBranch } from "../../mods/agent-tasks/shared/pulls.js";

const pull = (more = {}) => ({ repo: "acme/shop", source: "acme/shop", number: 42, branch: "export", ...more });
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
