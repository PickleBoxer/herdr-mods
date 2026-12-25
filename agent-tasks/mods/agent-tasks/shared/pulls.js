// What several views need of pull requests: the list, their identity and status, and whether a checkout has their
// branch. The panels must agree on this, so it is only here.
// No Herdr imports, so `node --test agent-tasks/tests/shared/pulls.test.mjs` can run it.

// A pull request's identity, owner/repo#number, from its address. Also the "pull" label of an agent started on it.
export function pullId(url) {
  const [, repo, number] = url.match(/([^/]+\/[^/]+)\/pull\/(\d+)/) ?? [];
  return repo ? `${repo.toLowerCase()}#${number}` : null;
}

// Your own pull requests, then the ones that request your review, which have requested set.
export const listed = (data) => !data ? [] : [
  ...data.mine.pulls.map((x) => ({ ...x, requested: false })), ...data.reviews.pulls.map((x) => ({ ...x, requested: true }))];

// Whether to read a task's pull request. Done tasks count too: agents often open it after they finish.
export function wantsPr({ branch }) {
  return Boolean(branch) && !["main", "master"].includes(branch);
}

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

// Needs you and Ready are only for your own: the author fixes and merges the ones you review.
export function inTab({ requested, draft, review, conflicts, checks }, tab) {
  if (tab === "all") return true;
  if (tab === "reviews" || requested) return requested && tab === "reviews";
  if (tab === "needs") return checks === "failed" || review === "CHANGES_REQUESTED" || conflicts;
  return review === "APPROVED" && checks === "passed" && !conflicts && !draft;
}

// A row's one status, as [text, name of a theme color]: the first problem and how many more there are, else what the
// pull request waits for. Only the author fixes problems, so not for the ones you review.
export function status(x) {
  const { requested, draft, review, conflicts, checks } = x;
  if (requested) return ["Review", "accent"];
  const [first, ...more] = [checks === "failed" && "Checks failed", review === "CHANGES_REQUESTED" && "Changes requested", conflicts && "Conflicts"].filter(Boolean);
  if (first) return [more.length ? `${first} +${more.length}` : first, "ansi1"];
  if (draft) return ["Draft", "dim"];
  if (inTab(x, "ready")) return ["Ready to merge", "ansi2"];
  if (checks === "running") return ["Checks running", "dim"];
  if (review === "APPROVED") return ["Approved", "ansi2"];
  if (review === "REVIEW_REQUIRED") return ["Waiting for review", "dim"];
  return checks === "passed" ? ["Checks passed", "ansi2"] : ["No review", "dim"];
}
