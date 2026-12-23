// What the Tasks panel shows of a task's branch: its changes since the base, the diff and the pull request.
// main.js runs CHANGES every 30 s and PR every 3 min, only for unfolded tasks.
// No Herdr imports, so `node --test branch.test.mjs` can run it.

// What a branch changed since its base, uncommitted and new files included, without .agents/. The base is where
// it left the remote's default branch, else a local main or master, else only uncommitted work counts.
// New files go into a copy of the index, because git diff leaves out untracked files. The repo's own index
// stays as it is. Paths that end in / are repos inside this one, such as worktrees.
const BRANCH = String.raw`
git rev-parse -q --verify HEAD >/dev/null 2>&1 || exit 0
base=HEAD
for ref in origin/HEAD origin/main origin/master main master; do
  found=$(git merge-base HEAD "$ref" 2>/dev/null) && base=$found && break
done
index=$(mktemp) || exit 1
trap 'rm -f "$index"' EXIT
trap 'exit 130' HUP INT TERM
cp "$(git rev-parse --git-path index)" "$index" || exit 1
export GIT_INDEX_FILE="$index"
git ls-files --others --exclude-standard -- . ':(exclude).agents' | grep -v '/"\{0,1\}$' |
  git --literal-pathspecs add --intent-to-add --pathspec-from-file=- 2>/dev/null
`;

export const CHANGES = `${BRANCH}
git rev-list --count "$base..HEAD"
git diff --numstat --no-ext-diff --no-textconv "$base" -- . ':(exclude).agents' |
  awk '{ files++; add += $1; del += $2 } END { print files + 0, add + 0, del + 0 }'`;

const DIFF = `${BRANCH}
git diff "$base" -- . ':(exclude).agents'`;

// CHANGES' output as { commits, files, add, del }, or null when the branch has no changes.
export function parseChanges(output) {
  const [commits, files, add, del] = output.trim().split(/\s+/).map(Number);
  return commits || files ? { commits, files, add, del } : null;
}

// The tab.new arguments that show what a task's branch changed, in a terminal in its checkout.
export function diffTab(task) {
  return { name: `Diff: ${task.branch ?? "detached"}`, folder: task.checkout, argv: ["sh", "-c", DIFF] };
}

// The pull request of the checkout's branch. Mods don't run in a shell, so direnv's hook never sets the folder's
// GH_TOKEN for them. Plain gh when direnv is missing or the folder's .envrc isn't allowed.
const GH = "gh pr view --json number,url,state,statusCheckRollup";
export const PR = `direnv exec . true 2>/dev/null && exec direnv exec . ${GH}
exec ${GH}`;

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
