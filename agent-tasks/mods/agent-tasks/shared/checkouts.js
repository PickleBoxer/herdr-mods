// Reads the checkouts of a repo and finds the one a folder is in, for every view that matches by checkout.
// No Herdr imports, so `node --test agent-tasks/tests/shared/checkouts.test.mjs` can run it.
//
// A checkout is { path, branch, rebasing }: a worktree of a repo, the main one included. Branch is null when it is
// detached, except during a rebase: then it is the branch being rebased.

// Defines the shell function worktrees, which prints the checkouts of the repo that folder $1 is in, for
// parseWorktrees. Records start with \x1e and a letter: W a checkout, then B its branch if it has one, and G when a
// rebase runs there. During a rebase git detaches the checkout and keeps the branch's name in a file. Without bare
// repos, and without worktrees whose folder is gone.
export const WORKTREES = String.raw`
worktrees() {
  git -C "$1" worktree list --porcelain | while IFS= read -r line; do
    case "$line" in
      "worktree "*) wt=${"$"}{line#worktree } branch= rebasing= skip= ;;
      "branch refs/heads/"*) branch=${"$"}{line#branch refs/heads/} ;;
      detached)
        gitdir=$(git -C "$wt" rev-parse --absolute-git-dir 2>/dev/null) || continue
        head=$(cat "$gitdir/rebase-merge/head-name" "$gitdir/rebase-apply/head-name" 2>/dev/null)
        [ -n "$head" ] && rebasing=1
        # "detached HEAD" when it was detached before the rebase too.
        case "$head" in refs/heads/*) branch=${"$"}{head#refs/heads/} ;; esac ;;
      bare | prunable*) skip=1 ;;
      "")
        [ -n "$skip" ] && continue
        printf '\036W%s\n' "$wt"
        [ -n "$branch" ] && printf '\036B%s\n' "$branch"
        [ -n "$rebasing" ] && printf '\036G\n' ;;
    esac
  done
}`;

// The checkouts in a script's output, which can have other records too.
export function parseWorktrees(output) {
  const found = [];
  for (const record of output.split("\x1e").slice(1)) {
    const value = record.slice(1, record.indexOf("\n"));
    if (record[0] === "W") found.push({ path: value, branch: null, rebasing: false });
    else if (record[0] === "B") found.at(-1).branch = value;
    else if (record[0] === "G") found.at(-1).rebasing = true;
  }
  return found;
}

// The checkout a folder is in, or null: the deepest one, because a worktree can sit inside another.
export const checkoutAt = (checkouts, cwd) => checkouts.filter(({ path }) => cwd === path || cwd?.startsWith(`${path}/`))
  .sort((a, b) => b.path.length - a.path.length)[0] ?? null;
