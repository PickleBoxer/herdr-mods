// Reads the checkouts of a repo and finds the one a folder is in.
// No Herdr imports, so node can test it.
//
// A checkout is { path, branch, rebasing }: a worktree of a repo, the main one included. Branch is null when it is
// detached, but during a rebase it is the branch being rebased.

// The shell function worktrees prints the checkouts of the repo that folder $1 is in. Records start with \x1e and a
// letter: W a checkout, then B its branch if it has one, and G when a rebase runs there. Skips bare repos and
// worktrees whose folder is gone.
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

// The output can have other records too.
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

// The deepest one, because a worktree can sit inside another.
export const checkoutAt = (checkouts, cwd) => checkouts.filter(({ path }) => cwd === path || cwd?.startsWith(`${path}/`))
  .sort((a, b) => b.path.length - a.path.length)[0] ?? null;
