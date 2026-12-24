// Reads pull requests for the status mod: a branch's one with its checks, and your open ones from all repos.
// No Herdr imports, so `node --test agent-tasks/tests/status/github.test.mjs` can run it.

// Mods don't run in a shell, so direnv's hook never sets the folder's GH_TOKEN for them. Plain gh when direnv is
// missing or the folder's .envrc isn't allowed.
const withDirenv = (gh) => `direnv exec . true 2>/dev/null && exec direnv exec . ${gh}
exec ${gh}`;

// The pull request of the checkout's branch.
export const PR = withDirenv("gh pr view --json number,url,state,statusCheckRollup");

const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];

// PR's output as { number, url, state }. State is merged or closed, else its checks: failed, running, passed,
// or null without checks. A check that ran again counts once, with its last run.
export function parsePr(output) {
  const { number, url, state, statusCheckRollup } = JSON.parse(output);
  if (state !== "OPEN") return { number, url, state: state.toLowerCase() };
  const last = new Map();
  for (const check of statusCheckRollup ?? []) {
    const id = JSON.stringify([check.workflowName, check.name ?? check.context]), old = last.get(id);
    if (!old || (check.startedAt ?? "") >= (old.startedAt ?? "")) last.set(id, check);
  }
  // Actions checks have a status and a conclusion, commit statuses from other CI only a state.
  const results = [...last.values()].map((c) => {
    if (c.status ? c.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(c.state)) return "running";
    return PASSED.includes(c.status ? c.conclusion : c.state) ? "passed" : "failed";
  });
  return { number, url, state: ["failed", "running", "passed"].find((x) => results.includes(x)) ?? null };
}

// What is known of a branch after a read, as { value, at }: its pull request, or null when it has none, and when gh
// last answered. A failed read, such as without a network, says nothing new, so the last stays. Result is exec's for
// PR, or null when it didn't run or timed out.
export function prAfter(result, last, now = Date.now()) {
  if (result?.code === 0) { try { return { value: parsePr(result.stdout), at: now }; } catch { return last; } }
  return /no pull requests found/i.test(result?.stderr ?? "") ? { value: null, at: now } : last;
}

// Newest changes first, so a search with more than 50 results leaves out the oldest.
export const SEARCHES = {
  mine: "is:pr is:open author:@me archived:false sort:updated-desc",
  reviews: "is:pr is:open user-review-requested:@me archived:false sort:updated-desc",
};

const QUERY = `query($q: String!) { search(type: ISSUE, first: 50, query: $q) { issueCount nodes {
  ... on PullRequest { number title url isDraft reviewDecision mergeable headRefName
    headRepository { nameWithOwner } repository { nameWithOwner } author { login }
    commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } } } }`;

// The arguments of sh that run one of SEARCHES.
export const pullsArgs = (search) => ["-c", withDirenv('gh api graphql -f query="$1" -f q="$2"'), "sh", QUERY, search];

const CHECKS = { SUCCESS: "passed", FAILURE: "failed", ERROR: "failed", PENDING: "running", EXPECTED: "running" };

// Source is the repo the branch is in: a fork, or null when that was deleted.
// Mergeable is UNKNOWN while GitHub works it out, so only CONFLICTING counts.
const pull = (x) => ({
  repo: x.repository.nameWithOwner, source: x.headRepository?.nameWithOwner ?? null, number: x.number, title: x.title, url: x.url, author: x.author?.login ?? "ghost",
  branch: x.headRefName, draft: x.isDraft, review: x.reviewDecision, conflicts: x.mergeable === "CONFLICTING",
  checks: CHECKS[x.commits.nodes[0]?.commit.statusCheckRollup?.state] ?? null,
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
