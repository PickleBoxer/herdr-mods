// Matches pull requests with checkouts. The Tasks and PRs panels must agree on this, so it is only here.
// No Herdr imports, so `node --test agent-tasks/tests/shared/pulls.test.mjs` can run it.

// The git config that the match needs, as a shell command. It runs in the repo.
export const REMOTES = String.raw`git config --get-regexp '^(remote\..*\.url|branch\..*\.(remote|merge))$'`;

// The repo in a remote's address, whatever the host: it can be an SSH alias, such as git@github-work.com:acme/shop.git.
const repoIn = (address) => address?.match(/[:/]([^/:]+\/[^/:]+?)(?:\.git)?\/?$/)?.[1].toLowerCase() ?? null;

// The lines of REMOTES by name.
export const configOf = (lines) => new Map(lines.filter(Boolean).map((l) => { const at = l.indexOf(" "); return [l.slice(0, at), l.slice(at + 1)]; }));

// The repos (owner/name, lowercase) of the git remotes.
export const remotesOf = (config) => [...config].filter(([key]) => key.startsWith("remote.")).map(([, url]) => repoIn(url)).filter(Boolean);

// What a branch tracks as { repo, ref }, or null.
export function upstreamOf(config, branch) {
  // "gh pr checkout" can set a remote's address here instead of its name.
  const remote = config.get(`branch.${branch}.remote`), ref = config.get(`branch.${branch}.merge`);
  const repo = branch && repoIn(config.get(`remote.${remote}.url`) ?? remote);
  return repo && ref ? { repo, ref } : null;
}

// Whether a checkout, { branch, remotes, upstream }, has a pull request's branch. The name alone isn't enough, because
// a fork's branch can have the name of another one here, such as main. Pulls are { repo, source, number, branch }.
export function hasBranch({ branch, remotes, upstream }, pull) {
  const source = pull.source?.toLowerCase();
  if (upstream?.ref.startsWith("refs/pull/"))
    return upstream.repo === pull.repo.toLowerCase() && upstream.ref === `refs/pull/${pull.number}/head`;
  if (!source) return false;
  // gh names a fork's main owner/main. Any other name is new work that started from the pull request's branch.
  if (upstream?.ref === `refs/heads/${pull.branch}`)
    return upstream.repo === source && (branch === pull.branch || branch.endsWith(`/${pull.branch}`));
  return branch === pull.branch && remotes.includes(source);
}

// The checkout that has a pull request's branch, or null.
export const checkoutOf = (pull, checkouts) => checkouts.find((x) => hasBranch(x, pull)) ?? null;
