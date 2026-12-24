// What the Tasks panel shows of a task's branch: its changes since the base and the diff.
// main.js runs CHANGES every 30 s, only for unfolded tasks. The status mod reads the pull request.
// No Herdr imports, so `node --test agent-tasks/tests/tasks/branch.test.mjs` can run it.

import { WORKTREES } from "../shared/checkouts.js";

// Goes to where branch $1 is, and sets at to what to read there: HEAD where it is checked out, else its ref. Looks in this
// repo and its worktrees, then in the repos directly inside this folder, as status/github.js does. With $2 only in that
// folder. Without $1 it is the branch that is checked out here. Without the branch it prints nothing.
const FIND = String.raw`${WORKTREES}
branch=$1 at=HEAD
place() {
  tree=$(worktrees "$1" 2>/dev/null | awk -v b="$branch" 'BEGIN { RS = "\036" } { v = substr($0, 2); sub(/\n$/, "", v) }
    /^W/ { path = v } /^B/ && v == b { print path; exit }')
  if [ -n "$tree" ]; then cd "$tree"; return; fi
  for ref in $(git -C "$1" for-each-ref --format='%(refname)' "refs/heads/$branch" "refs/remotes/*/$branch" 2>/dev/null); do
    # Git also gives the branches under $branch/.
    case "$ref" in */"$branch") cd "$1" && at=$ref; return ;; esac
  done
  return 1
}
find_branch() {
  if [ -n "$1" ]; then place "$1"; return; fi
  place . && return
  [ "$PWD" = "$HOME" ] && return 1
  for git in */.git; do [ -e "$git" ] && place "${"$"}{git%/.git}" && return; done
  return 1
}
if [ -n "$branch" ]; then find_branch "$2" || exit 0; fi
`;

// What a branch changed since its base, uncommitted and new files included where it is checked out, without .agents/. The
// base is where it left the remote's default branch, else a local main or master, else only uncommitted work counts.
// New files go into a copy of the index, because git diff leaves out untracked files. The repo's own index
// stays as it is. Paths that end in / are repos inside this one, such as worktrees.
const BRANCH = String.raw`${FIND}
git rev-parse -q --verify "$at" >/dev/null 2>&1 || exit 0
base=$at
for ref in origin/HEAD origin/main origin/master main master; do
  found=$(git merge-base "$at" "$ref" 2>/dev/null) && base=$found && break
done
to=$at
if [ "$at" = HEAD ]; then
  to=
  index=$(mktemp) || exit 1
  trap 'rm -f "$index"' EXIT
  trap 'exit 130' HUP INT TERM
  cp "$(git rev-parse --git-path index)" "$index" || exit 1
  export GIT_INDEX_FILE="$index"
  git ls-files --others --exclude-standard -- . ':(exclude).agents' | grep -v '/"\{0,1\}$' |
    git --literal-pathspecs add --intent-to-add --pathspec-from-file=- 2>/dev/null
fi
`;

export const CHANGES = `${BRANCH}
git rev-list --count "$base..$at"
git diff --numstat --no-ext-diff --no-textconv "$base" $to -- . ':(exclude).agents' |
  awk '{ files++; add += $1; del += $2 } END { print files + 0, add + 0, del + 0 }'`;

const DIFF = `${BRANCH}
git diff "$base" $to -- . ':(exclude).agents'`;

// The arguments of sh that run CHANGES or DIFF for a task's branch, in its checkout. Folder is the one its pull request
// was found in, as the status mod shares it, or null.
const argsOf = (script, { branch, onBranch }, folder) => ["-c", script, "sh", onBranch ? "" : branch ?? "", folder ?? ""];
export const changesArgs = (task, folder = null) => argsOf(CHANGES, task, folder);

// CHANGES' output as { commits, files, add, del }, or null when the branch has no changes.
export function parseChanges(output) {
  const [commits, files, add, del] = output.trim().split(/\s+/).map(Number);
  return commits || files ? { commits, files, add, del } : null;
}

// Changes in words, such as "2 commits · 4 files · +106 −1".
export function changesText({ commits, files, add, del }) {
  const count = (n, word) => n > 0 && `${n} ${word}${n === 1 ? "" : "s"}`;
  return [count(commits, "commit"), count(files, "file"), [add > 0 && `+${add}`, del > 0 && `−${del}`].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
}

// The tab.new arguments that show what a task's branch changed, in a terminal in its checkout. Folder as in changesArgs.
export function diffTab(task, folder = null) {
  return { name: `Diff: ${task.branch ?? "detached"}`, folder: task.checkout, argv: ["sh", ...argsOf(DIFF, task, folder)] };
}

// Whether to read a task's pull request. Done tasks count too: agents often open it after they finish.
export function wantsPr({ branch }) {
  return Boolean(branch) && !["main", "master"].includes(branch);
}

// Why a task's pull request (as the status mod shares it) needs work, or null.
export function prAlert(pr) {
  if (pr?.state === "failed") return `Checks failed on #${pr.number}${pr.conflicts ? ", and it has conflicts with its base branch" : ""}`;
  return pr?.conflicts ? `#${pr.number} has conflicts with its base branch` : null;
}

// A pull request's task, or null: the first unfinished one on its branch, else the done one that changed last.
export function pullTask({ branch }, tasks) {
  const same = (tasks ?? []).filter((x) => wantsPr(x) && x.branch === branch);
  return same.find((x) => x.status !== "done") ?? same.toSorted((a, b) => (b.updated ?? 0) - (a.updated ?? 0))[0] ?? null;
}
