// Reads the checkouts for the PRs panel. Finds a pull request's checkout, task and agent, and where a new agent can work
// on it.
// No Herdr imports, so `node --test agent-tasks/tests/pulls/checkouts.test.mjs` can run it.

import { mostUrgent } from "../shared/agent.js";
import { WORKTREES, checkoutAt, parseWorktrees } from "../shared/checkouts.js";
import { REMOTES, configOf, hasBranch, pullId, remotesOf, upstreamOf, wantsPr } from "../shared/pulls.js";

// A checkout here also has { from, remotes, upstream }: from is the folder it was found through, remotes are the repos
// (owner/name, lowercase) of its git remotes, and upstream is { repo, ref } of what the branch tracks, or null.

// Prints the worktrees and remotes of the repos that the folders in its arguments are in, and of those directly inside
// them, because a workspace folder can hold several. Each repo once. Not inside the home folder: macOS would ask for
// access to Documents and others. Records start with \x1e and a letter: D a folder from the arguments, F the same with a
// repo it led to, R the same before that repo's worktrees (W, B and G, as in shared/checkouts.js), C a repo with its git
// config. All but D and F only once per repo.
export const CHECKOUTS = String.raw`${WORKTREES}
seen='|'
show() {
  repo=$(cd "$1" 2>/dev/null && cd "$(git rev-parse --git-common-dir 2>/dev/null || echo /dev/null)" 2>/dev/null && pwd -P) || return
  printf '\036F%s\n%s\n' "$2" "$repo"
  case "$seen" in *"|$repo|"*) return ;; esac
  seen="$seen$repo|"
  printf '\036R%s\n' "$2"
  worktrees "$1"
  printf '\036C%s\n' "$repo"
  (cd "$1" && ${REMOTES})
}
for dir; do
  printf '\036D%s\n' "$dir"
  show "$dir" "$dir"
  [ "$dir" = "$HOME" ] && continue
  for git in "$dir"/*/.git; do [ -e "$git" ] && show "${"$"}{git%/.git}" "$dir"; done
done
exit 0`;

// The repos of each folder's remotes, as { folder: [owner/name] }: its own repo's and those directly inside it.
export function parseRepos(output) {
  const records = output.split("\x1e").slice(1).map((x) => x.split("\n"));
  const remotes = new Map(records.filter(([first]) => first[0] === "C").map(([first, ...lines]) => [first.slice(1), remotesOf(configOf(lines))]));
  const found = {};
  for (const [first, repo] of records) {
    if (first[0] === "D") found[first.slice(1)] = [];
    if (first[0] === "F") found[first.slice(1)] = [...new Set([...found[first.slice(1)], ...remotes.get(repo) ?? []])];
  }
  return found;
}

export function parseCheckouts(output) {
  // One part per repo: the folder that led to it, its worktrees and its git config.
  return output.split("\x1eR").slice(1).flatMap((repo) => {
    const from = repo.slice(0, repo.indexOf("\n"));
    const [, ...lines] = repo.split("\x1e").find((x) => x[0] === "C")?.split("\n") ?? [];
    const config = configOf(lines), remotes = remotesOf(config);
    return parseWorktrees(repo).map((x) => ({ ...x, from, remotes, upstream: upstreamOf(config, x.branch) }));
  });
}

// The checkout that has a pull request's branch, or null.
export const checkoutOf = (pull, checkouts) => checkouts.find((x) => hasBranch(x, pull)) ?? null;

// A pull request's task, or null: the first unfinished one on its branch, else the done one that changed last.
export function pullTask({ branch }, tasks) {
  const same = (tasks ?? []).filter((x) => wantsPr(x) && x.branch === branch);
  return same.find((x) => x.status !== "done") ?? same.toSorted((a, b) => (b.updated ?? 0) - (a.updated ?? 0))[0] ?? null;
}

// The agent in a checkout, or null, as mostUrgent picks it. Agents are { address, cwd, status, since, pull }, with pull
// the terminal's "pull" label.
export const agentIn = (checkout, checkouts, agents) => mostUrgent(agents.filter((a) => checkoutAt(checkouts, a.cwd)?.path === checkout.path));

// The agent on a pull request, or null, with by: "label" for one whose label names it, wherever its folder is, else
// "task" for onTask, the one on the pull request's task, else "folder" for the one in the checkout, which can be null.
export function agentOn(pull, checkout, checkouts, agents, onTask = null) {
  const labelled = mostUrgent(agents.filter((a) => a.pull && a.pull === pullId(pull.url)));
  if (labelled) return { ...labelled, by: "label" };
  if (onTask) return { ...onTask, by: "task" };
  const inside = checkout && agentIn(checkout, checkouts, agents);
  return inside && { ...inside, by: "folder" };
}

// Where an agent can work on a pull request: the checkout that has its branch, else the main one of its repo, with away
// set. The repo the branch is in comes first, then the one it merges into. Null without one, or when its fork was deleted.
export function workplaceOf(pull, checkouts) {
  const own = checkoutOf(pull, checkouts);
  if (own || !pull.source) return own;
  // Git lists a repo's main checkout first.
  const main = [pull.source, pull.repo].map((repo) => checkouts.find((x) => x.remotes.includes(repo.toLowerCase()))).find(Boolean);
  return main ? { ...main, away: true } : null;
}

// The space for a checkout's new tab: one with a pane in it, else one in the folder that led to it, else null.
// Folders are the panes' { cwd, space }.
export const spaceOf = (checkout, checkouts, folders) => (folders.find((f) => checkoutAt(checkouts, f.cwd)?.path === checkout.path)
  ?? folders.find((f) => f.cwd === checkout.from))?.space ?? null;
