// Reads pull requests for the status view: a branch's one with its checks, and your open ones from all repos.
// No Herdr imports, so `node --test agent-tasks/tests/status/github.test.mjs` can run it.

import { REMOTES, configOf, hasBranch, remotesOf, upstreamOf } from "../shared/pulls.js";

// Mods don't run in a shell, so direnv's hook never sets the folder's GH_TOKEN for them. Plain gh when direnv is
// missing or the folder's .envrc isn't allowed.
const withDirenv = (gh) => `direnv exec . true 2>/dev/null && exec direnv exec . ${gh}
exec ${gh}`;

// Prints a part for each repo that can have the pull request of branch $1, each after a \x1d: the folder's own repo, and
// those directly inside it that know the branch, because a workspace folder can hold several. Not the ones inside when the
// folder's own repo knows the branch, and not inside the home folder, as in pulls/checkouts.js.
// A part is "folder" and where the repo is, from here, its git config, then after each \x1e the pull requests that can be the branch's: those from a
// branch with its name, and with the name it tracks when gh made it as owner/name. Not "gh pr view" without a number:
// it has its own match, which changes with git's push.default, and it fails during a rebase.
const BRANCH = String.raw`
fields=number,url,state,mergeable,statusCheckRollup,headRefName,headRepository,headRepositoryOwner
list() { printf '\036'; gh pr list --head "$1" --state all --limit 20 --json $fields; }
knows() { [ -n "$(git -C "$1" for-each-ref --count=1 "refs/heads/$2" "refs/remotes/*/$2" 2>/dev/null)" ]; }
ask() (
  cd "$1" || exit
  printf '\035folder %s\n' "$1"
  ${REMOTES}
  merge=$(git config "branch.$2.merge")
  case "$merge" in refs/pull/*/head)
    number=${"$"}{merge#refs/pull/}
    printf '\036'
    exec gh pr view "${"$"}{number%/head}" --json $fields ;;
  esac
  list "$2" || exit
  case "$2" in */"${"$"}{merge#refs/heads/}") list "${"$"}{merge#refs/heads/}" ;; esac
)
if [ -n "$(git remote)" ]; then
  ask . "$1" || exit
  knows . "$1" && exit 0
fi
[ "$PWD" = "$HOME" ] && exit 0
for git in */.git; do
  repo=${"$"}{git%/.git}
  [ -e "$git" ] && knows "$repo" "$1" || continue
  ask "$repo" "$1" || exit
done
exit 0`;

// The arguments of sh that read a branch's pull request in its checkout. Also works during a rebase, when git has no branch.
export const branchArgs = (branch) => ["-c", withDirenv('sh -c "$1" sh "$2"'), "sh", BRANCH, branch];

const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];

// What branchArgs printed as the branch's pull request, or null: an open one first, else the newest of the
// first repo that has one. Throws without an answer.
export function parseBranch(branch, output) {
  const own = output.split("\x1d").filter(Boolean).flatMap((part) => ownPulls(branch, part))
    .sort((a, b) => (b.state === "OPEN") - (a.state === "OPEN"));
  return own.length ? withState(own[0]) : null;
}

// The same for one repo: all that are the branch's, newest first. Numbers of different repos don't compare.
function ownPulls(branch, part) {
  const [lines, ...answers] = part.split("\x1e"), config = configOf(lines.split("\n"));
  if (!answers.length) throw new Error("gh didn't answer");
  const checkout = { branch, remotes: remotesOf(config), upstream: upstreamOf(config, branch) };
  const folder = config.get("folder") ?? ".";
  return answers.flatMap((x) => JSON.parse(x)).map((x) => ({ ...x, folder })).filter((x) => hasBranch(checkout, {
    number: x.number, branch: x.headRefName, repo: x.url.split("/").slice(3, 5).join("/"),
    source: x.headRepository?.name && x.headRepositoryOwner?.login ? `${x.headRepositoryOwner.login}/${x.headRepository.name}` : null,
  })).sort((a, b) => b.number - a.number);
}

// The number of the Actions run a check is in, or null for other checks. Later runs have higher ones.
const runOf = (check) => Number(check.detailsUrl?.match(/\/actions\/runs\/(\d+)/)?.[1]) || null;

// Whether a check was cancelled and its workflow ran again later. The later run can have other names for its checks:
// a matrix job that was cancelled before it started is "tests", and "tests (1)" after.
const replaced = (check, checks) => check.conclusion === "CANCELLED" && Boolean(runOf(check))
  && checks.some((x) => x.workflowName === check.workflowName && runOf(x) > runOf(check));

// A pull request as { number, url, state, conflicts, folder }. State is merged or closed, else its checks: failed, running, passed,
// or null without checks. A check that ran again counts once, with its last run, and a replaced one doesn't count.
// Mergeable is UNKNOWN while GitHub works it out, so only CONFLICTING counts, and only for an open one.
// Folder is the one of its repo, from the folder that was read: "." or a repo directly inside it.
function withState({ number, url, state, mergeable, statusCheckRollup, folder }) {
  if (state !== "OPEN") return { number, url, state: state.toLowerCase(), conflicts: false, folder };
  const last = new Map(), checks = statusCheckRollup ?? [];
  for (const check of checks.filter((x) => !replaced(x, checks))) {
    const id = JSON.stringify([check.workflowName, check.name ?? check.context]), old = last.get(id);
    if (!old || (check.startedAt ?? "") >= (old.startedAt ?? "")) last.set(id, check);
  }
  // Actions checks have a status and a conclusion, commit statuses from other CI only a state.
  const results = [...last.values()].map((c) => {
    if (c.status ? c.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(c.state)) return "running";
    return PASSED.includes(c.status ? c.conclusion : c.state) ? "passed" : "failed";
  });
  return { number, url, state: ["failed", "running", "passed"].find((x) => results.includes(x)) ?? null, conflicts: mergeable === "CONFLICTING", folder };
}

// What is known of a branch after a read, as { value, at }: its pull request, or null when it has none, and when gh
// last answered. A failed read, such as without a network, says nothing new, so the last stays. Result is exec's for
// branchArgs, or null when it didn't run or timed out.
export function prAfter(branch, result, last, now = Date.now()) {
  if (result?.code !== 0) return last;
  try { return { value: parseBranch(branch, result.stdout), at: now }; } catch { return last; }
}

// Newest changes first, so a search with more than 50 results leaves out the oldest.
export const SEARCHES = {
  mine: "is:pr is:open author:@me archived:false sort:updated-desc",
  reviews: "is:pr is:open user-review-requested:@me archived:false sort:updated-desc",
};

const QUERY = `query($q: String!) { search(type: ISSUE, first: 50, query: $q) { issueCount nodes {
  ... on PullRequest { number title url isDraft reviewDecision mergeable headRefName changedFiles additions deletions updatedAt
    latestOpinionatedReviews(first: 50, writersOnly: true) { nodes { state } }
    headRepository { nameWithOwner } repository { nameWithOwner } author { login }
    commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } } } }`;

// The arguments of sh that run one of SEARCHES.
export const pullsArgs = (search) => ["-c", withDirenv('gh api graphql -f query="$1" -f q="$2"'), "sh", QUERY, search];

const CHECKS = { SUCCESS: "passed", FAILURE: "failed", ERROR: "failed", PENDING: "running", EXPECTED: "running" };

// GitHub's decision, which is null when the repo doesn't require reviews. Then the last review of each person with write
// access decides: a request for changes first, then an approval.
function reviewOf({ reviewDecision, latestOpinionatedReviews }) {
  const states = latestOpinionatedReviews?.nodes.map((x) => x?.state) ?? [];
  return reviewDecision ?? ["CHANGES_REQUESTED", "APPROVED"].find((x) => states.includes(x)) ?? null;
}

// Source is the repo the branch is in: a fork, or null when that was deleted.
// Mergeable is UNKNOWN while GitHub works it out, so only CONFLICTING counts.
const pull = (x) => ({
  repo: x.repository.nameWithOwner, source: x.headRepository?.nameWithOwner ?? null, number: x.number, title: x.title, url: x.url, author: x.author?.login ?? "ghost",
  branch: x.headRefName, draft: x.isDraft, review: reviewOf(x), conflicts: x.mergeable === "CONFLICTING",
  checks: CHECKS[x.commits.nodes[0]?.commit.statusCheckRollup?.state] ?? null,
  files: x.changedFiles, add: x.additions, del: x.deletions, updated: Date.parse(x.updatedAt),
});

// What pullsArgs printed as { pulls, count, error }. Count is how many the search found, also those that weren't read.
// Pulls and count are null when it failed. With both pulls and an error, GitHub hid a part of the answer.
export function parsePulls({ code, stdout, stderr }) {
  const failed = (error) => ({ pulls: null, count: null, error });
  if (code === 4) return failed("gh isn't signed in");
  let answer = null;
  try { answer = JSON.parse(stdout); } catch {}
  const search = answer?.data?.search, error = answer?.errors?.[0]?.message ?? null;
  if (search) return { pulls: search.nodes.filter((x) => x?.number).map(pull), count: search.issueCount, error };
  if (error) return failed(error);
  if (code !== 0) return failed(stderr.trim().split("\n").at(-1) || `exit code ${code}`);
  return failed(answer ? "GitHub's answer has no pull requests" : "GitHub's answer isn't JSON");
}

// What is known after both searches, as { mine, reviews, error, at }, the first two { pulls, count }. A failed search
// keeps its last answer, and at is when both last answered. Results are exec's, by the names in SEARCHES.
export function pullsAfter(results, last, now = Date.now()) {
  const mine = parsePulls(results.mine), reviews = parsePulls(results.reviews);
  const known = ({ pulls, count }, before) => pulls ? { pulls, count } : before ?? { pulls: [], count: 0 };
  return {
    mine: known(mine, last?.mine), reviews: known(reviews, last?.reviews), error: mine.error ?? reviews.error,
    at: mine.pulls && reviews.pulls ? now : last?.at ?? null,
  };
}
