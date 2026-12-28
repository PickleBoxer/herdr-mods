import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { branchArgs, parseBranch, parsePulls, prAfter, pullsAfter, pullsArgs } from "../../mods/agent-tasks/status/github.js";

test("gh gets the folder's account from direnv, else the active one", (t) => {
  const bin = mkdtempSync(join(tmpdir(), "gh-"));
  t.after(() => rmSync(bin, { recursive: true }));
  const program = (name, body) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const account = (args) => {
    const r = spawnSync("sh", args, { cwd: bin, encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin` } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  execFileSync("git", ["init", "-q"], { cwd: bin });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/shop.git"], { cwd: bin });
  program("gh", 'echo "${GH_TOKEN:-active} $1 $2"');
  assert.equal(account(pullsArgs("x")), "active api graphql");
  program("direnv", "exit 1"); // The .envrc isn't allowed.
  assert.equal(account(pullsArgs("x")), "active api graphql");
  program("direnv", 'shift 2; GH_TOKEN=folder exec "$@"');
  assert.match(account(branchArgs("export")), /folder pr list$/);
  assert.equal(account(pullsArgs("is:pr author:@me")), "folder api graphql");
  // The search has spaces and must stay one argument.
  program("gh", 'for last; do :; done; echo "$last"');
  assert.equal(account(pullsArgs("is:pr author:@me")), "q=is:pr author:@me");
});

const listed = (more = {}) => ({ number: 42, url: "https://github.com/acme/shop/pull/42", state: "OPEN", mergeable: "MERGEABLE", statusCheckRollup: [], headRefName: "export",
  headRepository: { name: "shop" }, headRepositoryOwner: { login: "acme" }, ...more });
const CONFIG = "remote.origin.url https://github.com/acme/shop.git\n";
const answer = (pulls, config = CONFIG) => ({ code: 0, stdout: `${config}\x1e${JSON.stringify(pulls)}`, stderr: "" });

test("reads a branch's git config, and the pull requests that can be its own", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "branch-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
  git("init", "-q");
  git("remote", "add", "origin", "https://github.com/acme/shop.git");
  writeFileSync(join(dir, "gh"), `#!/bin/sh\necho "$*" >> "$OUT"\n[ -z "$FAIL" ] || { echo offline >&2; exit 1; }\n[ "$2" = view ] && echo '${JSON.stringify(listed())}' || echo '[]'\n`, { mode: 0o755 });
  writeFileSync(join(dir, "direnv"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const read = (branch, merge, env = {}) => {
    if (merge) { git("config", `branch.${branch}.remote`, "origin"); git("config", `branch.${branch}.merge`, merge); }
    writeFileSync(join(dir, "out"), "");
    const r = spawnSync("sh", branchArgs(branch), { cwd: dir, encoding: "utf8", env: { PATH: `${dir}:${process.env.PATH}`, OUT: join(dir, "out"), ...env } });
    return { r, asked: readFileSync(join(dir, "out"), "utf8").trim().split("\n").map((x) => x.replace(/ --(state|limit|json) \S+/g, "")) };
  };
  assert.deepEqual(read("export").asked, ["pr list --head export"]);
  assert.deepEqual(read("feat/a b;c").asked, ["pr list --head feat/a b;c"]);
  assert.deepEqual(read("export-2", "refs/heads/export").asked, ["pr list --head export-2"], "new work from another branch");
  assert.deepEqual(read("ann/main", "refs/heads/main").asked, ["pr list --head ann/main", "pr list --head main"], "as gh names a fork's main");
  const itself = read("any", "refs/pull/42/head");
  assert.deepEqual(itself.asked, ["pr view 42"]);
  assert.equal(parseBranch("any", itself.r.stdout).number, 42);
  const failed = read("export", null, { FAIL: "1" }).r;
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /offline/);
});

test("a branch's pull request can be in a repo directly inside the folder", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "workspace-"))), out = join(dir, "out");
  t.after(() => rmSync(dir, { recursive: true }));
  const git = (repo, ...args) => execFileSync("git", ["-C", join(dir, repo), "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { stdio: "pipe" });
  const clone = (repo, ...branches) => {
    mkdirSync(join(dir, repo), { recursive: true });
    git(repo, "init", "-qb", "main");
    git(repo, "commit", "-q", "--allow-empty", "-m", "one");
    if (repo) git(repo, "remote", "add", "origin", `https://github.com/acme/${repo}.git`);
    for (const branch of branches) git(repo, "branch", branch);
  };
  clone("");
  clone("shop", "export", "both");
  clone("web one", "both");
  git("web one", "update-ref", "refs/remotes/origin/pushed", "main");
  // Answers for the repo it runs in, named after its folder: number 1 in the shop, 2 in the others. MERGED makes the shop's merged.
  writeFileSync(join(dir, "gh"), `#!/bin/sh
repo=$(basename "$PWD"); echo "$repo: $4" >> "$OUT"
[ "$FAIL" = "$repo" ] && exit 1
number=2; state=OPEN; [ "$repo" = shop ] && number=1 && state=\${MERGED:-OPEN}
printf '[{"number":%s,"url":"https://github.com/acme/%s/pull/1","state":"%s","headRefName":"%s","headRepository":{"name":"%s"},"headRepositoryOwner":{"login":"acme"}}]' $number "$repo" $state "$4" "$repo"
`, { mode: 0o755 });
  writeFileSync(join(dir, "direnv"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  let output = "";
  const read = (branch, env = {}) => {
    writeFileSync(out, "");
    const r = spawnSync("sh", branchArgs(branch), { cwd: dir, encoding: "utf8", env: { PATH: `${dir}:${process.env.PATH}`, HOME: "/nowhere", OUT: out, ...env } });
    output = r.stdout;
    return { code: r.status, asked: readFileSync(out, "utf8").trim().split("\n").filter(Boolean), number: r.status === 0 ? parseBranch(branch, r.stdout)?.number ?? null : null };
  };
  assert.deepEqual(read("export"), { code: 0, asked: ["shop: export"], number: 1 }, "only the repo that has the branch");
  assert.deepEqual(read("pushed"), { code: 0, asked: ["web one: pushed"], number: 2 }, "a branch that is only on the remote");
  assert.deepEqual(read("not-yet"), { code: 0, asked: [], number: null }, "no repo has it: no pull request, not a failed read");
  assert.deepEqual(read("both"), { code: 0, asked: ["shop: both", "web one: both"], number: 1 });
  assert.equal((read("pushed"), parseBranch("pushed", output).folder), "web one");
  assert.equal(read("both", { MERGED: "MERGED" }).number, 2, "an open one first");
  assert.equal(read("both", { FAIL: "web one" }).code, 1);
  assert.deepEqual(read("export", { HOME: dir }).asked, [], "not inside the home folder");
  // With a remote, the folder's own repo is asked too, and only that one when it has the branch.
  git("", "remote", "add", "origin", "https://github.com/acme/workspace.git");
  assert.equal(read("export").asked.length, 2);
  git("", "branch", "export");
  assert.equal(read("export").asked.length, 1);
  assert.notEqual(read("export").asked[0], "shop: export");
});

test("a branch's pull request is one that the PRs panel would match with its checkout", () => {
  const number = (pulls, branch = "export", config = CONFIG) => parseBranch(branch, answer(pulls, config).stdout)?.number ?? null;
  assert.equal(number([listed()]), 42);
  assert.equal(number([]), null);
  assert.equal(number([listed({ number: 7, headRepositoryOwner: { login: "stranger" } })]), null, "a fork's branch with the same name");
  assert.equal(number([listed({ headRepository: null, headRepositoryOwner: null })]), null, "a deleted fork");
  assert.equal(number([listed()], "export-2", `${CONFIG}branch.export-2.remote origin\nbranch.export-2.merge refs/heads/export\n`), null);
  // An open one first, else the newest.
  assert.equal(number([listed({ number: 9, state: "CLOSED" }), listed({ number: 8 })]), 8);
  assert.equal(number([listed({ number: 8, state: "MERGED" }), listed({ number: 9, state: "CLOSED" })]), 9);
});

test("the state of a branch's pull request", () => {
  const url = "https://github.com/acme/shop/pull/42";
  const pr = (statusCheckRollup, state = "OPEN") => parseBranch("export", answer([listed({ statusCheckRollup, state })]).stdout);
  const run = (name, conclusion, startedAt = "2026-01-01T10:00:00Z") =>
    ({ workflowName: "ci", name, status: conclusion ? "COMPLETED" : "IN_PROGRESS", conclusion: conclusion ?? "", startedAt });
  assert.deepEqual(pr([]), { number: 42, url, state: null, conflicts: false, folder: "." });
  assert.equal(pr([run("test", "SUCCESS"), run("deploy", "SKIPPED")]).state, "passed");
  assert.equal(pr([run("test", "SUCCESS"), run("lint")]).state, "running");
  assert.equal(pr([run("test", "TIMED_OUT"), run("lint")]).state, "failed");
  // Run again: only the last run counts, in any order.
  assert.equal(pr([run("test", "SUCCESS", "2026-01-01T11:00:00Z"), run("test", "FAILURE")]).state, "passed");
  // Cancelled because a later run of the workflow took over, which names its matrix jobs. Actions puts the run in the address.
  const of = (id, check) => ({ ...check, detailsUrl: `https://github.com/acme/shop/actions/runs/${id}/job/1` });
  const cancelled = of(100, run("tests", "CANCELLED"));
  assert.equal(pr([cancelled, of(101, run("tests (1)", "SUCCESS"))]).state, "passed");
  assert.equal(pr([cancelled, of(101, run("tests (1)"))]).state, "running");
  assert.equal(pr([cancelled, of(101, run("tests (1)", "FAILURE"))]).state, "failed");
  assert.equal(pr([cancelled, of(100, run("lint", "SUCCESS"))]).state, "failed", "no later run");
  assert.equal(pr([cancelled, of(99, run("lint", "SUCCESS"))]).state, "failed", "only an earlier run");
  assert.equal(pr([cancelled, of(101, { ...run("lint", "SUCCESS"), workflowName: "docs" })]).state, "failed", "another workflow");
  assert.equal(pr([of(100, run("tests", "FAILURE")), of(101, run("lint", "SUCCESS"))]).state, "failed", "only cancelled ones are replaced");
  // Commit statuses from other CI.
  assert.equal(pr([{ context: "ci/circle", state: "PENDING" }]).state, "running");
  assert.equal(pr([{ context: "ci/circle", state: "ERROR" }]).state, "failed");
  assert.equal(pr([{ context: "ci/circle", state: "SUCCESS" }]).state, "passed");
  assert.equal(pr([run("test", "FAILURE")], "MERGED").state, "merged");
  const conflicts = (mergeable, state = "OPEN") => parseBranch("export", answer([listed({ mergeable, state })]).stdout).conflicts;
  assert.equal(conflicts("CONFLICTING"), true);
  assert.equal(conflicts("UNKNOWN"), false, "GitHub still works it out");
  assert.equal(conflicts("CONFLICTING", "CLOSED"), false);
});

test("a failed read keeps the last pull request and its time, a branch without one clears it", () => {
  const value = { number: 42, url: "https://github.com/acme/shop/pull/42", state: "passed", conflicts: false, folder: "." }, last = { value, at: 1 };
  const failed = (stderr) => ({ code: 1, stdout: "", stderr });
  assert.deepEqual(prAfter("export", failed("error connecting to api.github.com"), last, 2), last);
  assert.deepEqual(prAfter("export", null, last, 2), last); // It timed out, or the machine can't be reached.
  assert.deepEqual(prAfter("export", { code: 0, stdout: "not JSON", stderr: "" }, last, 2), last);
  assert.deepEqual(prAfter("export", answer([]), last, 2), { value: null, at: 2 });
  assert.deepEqual(prAfter("export", answer([listed({ state: "MERGED" })]), last, 2), { value: { ...value, state: "merged" }, at: 2 });
});

const node = (more = {}) => ({
  number: 42, title: "Export orders", url: "https://github.com/acme/shop/pull/42", isDraft: false, reviewDecision: "APPROVED",
  mergeable: "MERGEABLE", headRefName: "export", headRepository: { nameWithOwner: "ann/shop" }, repository: { nameWithOwner: "acme/shop" }, author: { login: "ann" },
  changedFiles: 4, additions: 106, deletions: 1, updatedAt: "2026-01-01T10:00:00Z", commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] }, ...more,
});
const found = (nodes, issueCount = nodes.length, more = {}) =>
  ({ code: 0, stdout: JSON.stringify({ data: { search: { issueCount, nodes } }, ...more }), stderr: "" });
const offline = { code: 1, stdout: "", stderr: "direnv: loading .envrc\nerror connecting to api.github.com\n" };

test("a search's pull requests", () => {
  assert.deepEqual(parsePulls(found([node()], 73)), { count: 73, error: null, pulls: [{
    repo: "acme/shop", source: "ann/shop", number: 42, title: "Export orders", url: "https://github.com/acme/shop/pull/42", author: "ann", branch: "export",
    draft: false, review: "APPROVED", conflicts: false, checks: "passed", unresolved: 0, files: 4, add: 106, del: 1, updated: Date.UTC(2026, 0, 1, 10) }] });
  const pull = (more) => parsePulls(found([node(more)])).pulls[0];
  const checks = (statusCheckRollup) => pull({ commits: { nodes: [{ commit: { statusCheckRollup } }] } }).checks;
  assert.deepEqual(["FAILURE", "ERROR", "PENDING", "EXPECTED"].map((state) => checks({ state })), ["failed", "failed", "running", "running"]);
  assert.equal(checks(null), null);
  assert.equal(pull({ reviewDecision: null }).review, null);
  // Without required reviews GitHub decides nothing, so the last review of each person with write access counts.
  const review = (reviewDecision, ...states) => pull({ reviewDecision, latestOpinionatedReviews: { nodes: states.map((state) => ({ state })) } }).review;
  assert.equal(review(null), null);
  assert.equal(review(null, "APPROVED"), "APPROVED");
  assert.equal(review(null, "APPROVED", "CHANGES_REQUESTED"), "CHANGES_REQUESTED");
  assert.equal(review(null, "DISMISSED"), null);
  assert.equal(review("REVIEW_REQUIRED", "APPROVED"), "REVIEW_REQUIRED", "GitHub's decision wins, such as when two must approve");
  assert.equal(pull({ reviewThreads: { nodes: [{ isResolved: false }, { isResolved: true }, null, { isResolved: false }] } }).unresolved, 2);
  assert.equal(pull({ mergeable: "CONFLICTING" }).conflicts, true);
  assert.equal(pull({ mergeable: "UNKNOWN" }).conflicts, false); // GitHub still works it out.
  assert.equal(pull({ headRepository: null }).source, null); // A deleted fork.
  assert.equal(pull({ author: null }).author, "ghost"); // A deleted account.
});

test("a search's errors", () => {
  const error = (r) => parsePulls(r).error;
  assert.equal(error(offline), "error connecting to api.github.com");
  assert.equal(error({ code: 4, stdout: "", stderr: "To get started, run: gh auth login\nAlternatively, set GH_TOKEN" }), "gh isn't signed in");
  assert.equal(error({ code: 0, stdout: "<html>", stderr: "" }), "GitHub's answer isn't JSON");
  assert.equal(error({ code: 0, stdout: '{"data":null}', stderr: "" }), "GitHub's answer has no pull requests");
  // gh exits with 1 when GitHub hides a part, such as the checks from a token without that right. The rest still counts.
  const partial = parsePulls({ ...found([node(), null], 2, { errors: [{ message: "Resource not accessible" }] }), code: 1, stderr: "gh: Resource not accessible\n" });
  assert.equal(partial.error, "Resource not accessible");
  assert.deepEqual(partial.pulls.map((x) => x.number), [42]);
});

test("a failed search keeps its last pull requests and the time", () => {
  const first = pullsAfter({ mine: found([node()]), reviews: found([]) }, null, 1);
  assert.deepEqual([first.mine.pulls.length, first.mine.count, first.reviews.count, first.error, first.at], [1, 1, 0, null, 1]);
  const half = pullsAfter({ mine: offline, reviews: found([node({ number: 7 })]) }, first, 2);
  assert.deepEqual([half.mine, half.reviews.pulls[0].number, half.error, half.at], [first.mine, 7, "error connecting to api.github.com", 1]);
  assert.deepEqual(pullsAfter({ mine: found([]), reviews: found([]) }, half, 3), { mine: { pulls: [], count: 0 }, reviews: { pulls: [], count: 0 }, error: null, at: 3 });
  assert.deepEqual(pullsAfter({ mine: offline, reviews: offline }, null, 1).mine, { pulls: [], count: 0 });
  assert.equal(pullsAfter({ mine: offline, reviews: offline }, null, 1).at, null);
});
