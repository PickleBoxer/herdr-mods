// What the Tasks panel shows of a task's branch: its changes since the base and the diff.
// main.js runs CHANGES every 30 s, only for unfolded tasks. The status mod reads the pull request.
// No Herdr imports, so `node --test agent-tasks/tests/tasks/branch.test.mjs` can run it.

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

// Whether to read a task's pull request. Done tasks count too: agents often open it after they finish.
export function wantsPr({ branch }) {
  return Boolean(branch) && !["main", "master"].includes(branch);
}

// What a folded task says when its pull request (as the status mod shares it) needs work, as { text, tip }, or null.
// There is room for one, and failed checks come first.
export function prAlert(pr) {
  if (pr?.state === "failed") return { text: "CI failed", tip: `Checks failed on #${pr.number}${pr.conflicts ? ", and it has conflicts with its base branch" : ""}` };
  return pr?.conflicts ? { text: "Conflicts", tip: `#${pr.number} has conflicts with its base branch` } : null;
}

// Whether a task stands for its branch: the first unfinished one there, else the done one that changed last. Tasks
// in one checkout share a pull request, so only this one shows its failed checks and conflicts while folded.
export function leadsBranch(tasks, task) {
  const same = tasks.filter((x) => x.checkout === task.checkout && x.branch === task.branch);
  const lead = same.find((x) => x.status !== "done") ?? same.toSorted((a, b) => (b.updated ?? 0) - (a.updated ?? 0))[0];
  return lead === task;
}
