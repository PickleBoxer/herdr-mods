// Finds the local checkouts of pull requests for the PRs panel, and the agents in them.
// No Herdr imports, so `node --test checkouts.test.mjs` can run it.
//
// A checkout is { path, branch, from, remotes, upstream }: from is the folder it was found through, remotes are the
// repos (owner/name, lowercase) of its git remotes, and upstream is { repo, ref } of what the branch tracks, or null.

// Prints the worktrees and remotes of the repos that the folders in its arguments are in, and of those directly inside
// them, because a workspace folder can hold several. Each repo once. Not inside the home folder: macOS would ask for
// access to Documents and others. Records start with \x1e and a letter: R a folder from the arguments and the
// repo's worktrees, C the repo's git config.
export const CHECKOUTS = String.raw`
seen='|'
show() {
  repo=$(cd "$1" 2>/dev/null && cd "$(git rev-parse --git-common-dir 2>/dev/null || echo /dev/null)" 2>/dev/null && pwd -P) || return
  case "$seen" in *"|$repo|"*) return ;; esac
  seen="$seen$repo|"
  printf '\036R%s\n' "$2"
  git -C "$1" worktree list --porcelain
  printf '\036C\n'
  git -C "$1" config --get-regexp '^(remote\..*\.url|branch\..*\.(remote|merge))$'
}
for dir; do
  show "$dir" "$dir"
  [ "$dir" = "$HOME" ] && continue
  for git in "$dir"/*/.git; do [ -e "$git" ] && show "${"$"}{git%/.git}" "$dir"; done
done
exit 0`;

// The repo in a remote's address, whatever the host: it can be an SSH alias, such as git@github-work.com:acme/shop.git.
const repoIn = (address) => address?.match(/[:/]([^/:]+\/[^/:]+?)(?:\.git)?\/?$/)?.[1].toLowerCase() ?? null;

export function parseCheckouts(output) {
  const found = [];
  let worktrees = [], from = null;
  for (const record of output.split("\x1e").slice(1)) {
    const [first, ...lines] = record.split("\n");
    if (first[0] === "R") {
      from = first.slice(1);
      // One block per worktree. A detached or bare one has no branch, a prunable one has no folder anymore.
      worktrees = lines.join("\n").split("\n\n").filter((x) => !/^prunable/m.test(x))
        .map((x) => ({ path: x.match(/^worktree (.+)$/m)?.[1], branch: x.match(/^branch refs\/heads\/(.+)$/m)?.[1] }))
        .filter((x) => x.path && x.branch);
      continue;
    }
    const config = new Map(lines.filter(Boolean).map((l) => { const at = l.indexOf(" "); return [l.slice(0, at), l.slice(at + 1)]; }));
    const remotes = [...config].filter(([key]) => key.startsWith("remote.")).map(([, url]) => repoIn(url)).filter(Boolean);
    for (const { path, branch } of worktrees) {
      // "gh pr checkout" can set a remote's address here instead of its name.
      const remote = config.get(`branch.${branch}.remote`), ref = config.get(`branch.${branch}.merge`);
      const repo = repoIn(config.get(`remote.${remote}.url`) ?? remote);
      found.push({ path, branch, from, remotes, upstream: repo && ref ? { repo, ref } : null });
    }
  }
  return found;
}

// The checkout that has a pull request's branch, or null. The name alone isn't enough, because a fork's branch can
// have the name of another one here, such as main.
export function checkoutOf(pull, checkouts) {
  const source = pull.source?.toLowerCase();
  return checkouts.find(({ branch, remotes, upstream }) => {
    if (upstream?.ref.startsWith("refs/pull/"))
      return upstream.repo === pull.repo.toLowerCase() && upstream.ref === `refs/pull/${pull.number}/head`;
    if (!source) return false;
    // gh names a fork's main owner/main. Any other name is new work that started from the pull request's branch.
    if (upstream?.ref === `refs/heads/${pull.branch}`)
      return upstream.repo === source && (branch === pull.branch || branch.endsWith(`/${pull.branch}`));
    return branch === pull.branch && remotes.includes(source);
  }) ?? null;
}

// The deepest checkout a folder is in, because a worktree can sit inside another.
const pathOf = (checkouts, cwd) => checkouts.map((c) => c.path).filter((p) => cwd === p || cwd?.startsWith(`${p}/`))
  .sort((a, b) => b.length - a.length)[0];

const URGENCY = ["blocked", "done", "working", "idle"];

// The agent in a checkout, or null: the most urgent, then the last one that changed. Agents are { address, cwd, status, since }.
export const agentIn = (checkout, checkouts, agents) => agents.filter((a) => pathOf(checkouts, a.cwd) === checkout.path)
  .sort((a, b) => URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status) || (b.since ?? 0) - (a.since ?? 0))[0] ?? null;

// Not while an agent works in the checkout or waits there.
export const canFix = (pull, agent) => pull.checks === "failed" && !pull.requested && !["working", "blocked"].includes(agent?.status);

// The space for a checkout's new tab: one with a pane in it, else one in the folder that led to it, else null.
// Folders are the panes' { cwd, space }.
export const spaceOf = (checkout, checkouts, folders) => (folders.find((f) => pathOf(checkouts, f.cwd) === checkout.path)
  ?? folders.find((f) => f.cwd === checkout.from))?.space ?? null;

// The tab.new arguments that start an agent on a pull request's failed checks: Claude Code when it's installed, else
// the agent started most. Null without one. `known` is Herdr's knownAgents(). The message has only the address,
// because others can set a pull request's texts.
export function fixTab(pull, checkout, known) {
  const installed = known.filter((a) => a.installed), agent = installed.find((a) => a.key === "claude") ?? installed[0];
  if (!agent) return null;
  return {
    name: `Fix CI: ${pull.title}`, folder: checkout.path, argv: agent.run,
    task: `Checks failed on ${pull.url}. Its branch is checked out in this folder. Find them with "gh pr checks ${pull.url}" `
      + `and read their logs with "gh run view --log-failed". Fix only what made them fail.`,
  };
}
