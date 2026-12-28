// What several views need of pull requests: the list, their identity and status, and whether a checkout has their
// branch. The panels must agree on this, so it is only here.
// No Herdr imports, so node can test it.

// Returns owner/repo#number, or null. Also the "pull" label of an agent started on the pull request.
export function pullId(url) {
  const [, repo, number] = url.match(/([^/]+\/[^/]+)\/pull\/(\d+)/) ?? [];
  return repo ? `${repo.toLowerCase()}#${number}` : null;
}

export const listed = (data) => !data ? [] : [
  ...data.mine.pulls.map((x) => ({ ...x, requested: false })), ...data.reviews.pulls.map((x) => ({ ...x, requested: true }))];

// Done tasks count too: agents often open the pull request after they finish.
export function wantsPr({ branch }) {
  return Boolean(branch) && !["main", "master"].includes(branch);
}

export const REMOTES = String.raw`git config --get-regexp '^(remote\..*\.url|branch\..*\.(remote|merge))$'`;

// Takes any host, because it can be an SSH alias, such as git@github-work.com:acme/shop.git.
const repoIn = (address) => address?.match(/[:/]([^/:]+\/[^/:]+?)(?:\.git)?\/?$/)?.[1].toLowerCase() ?? null;

// The lines of REMOTES by name.
export const configOf = (lines) => new Map(lines.filter(Boolean).map((line) => {
  const at = line.indexOf(" ");
  return [line.slice(0, at), line.slice(at + 1)];
}));

// Returns each repo as owner/name, in lowercase.
export const remotesOf = (config) => [...config].filter(([key]) => key.startsWith("remote.")).map(([, url]) => repoIn(url)).filter(Boolean);

export function upstreamOf(config, branch) {
  // "gh pr checkout" can set a remote's address here instead of its name.
  const remote = config.get(`branch.${branch}.remote`), ref = config.get(`branch.${branch}.merge`);
  const repo = branch && repoIn(config.get(`remote.${remote}.url`) ?? remote);
  return repo && ref ? { repo, ref } : null;
}

// Takes a checkout as { branch, remotes, upstream }, and a pull request as { repo, source, number, branch }.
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

export function inTab({ requested, draft, review, unresolved, conflicts, checks }, tab) {
  if (tab === "all") return true;
  if (tab === "reviews" || requested) return requested && tab === "reviews";
  if (tab === "needs") return checks === "failed" || review === "CHANGES_REQUESTED" || unresolved > 0 || conflicts;
  return review === "APPROVED" && checks === "passed" && !(unresolved > 0) && !conflicts && !draft;
}

// Returns [text, name of a theme color].
export function status(x) {
  const { requested, draft, review, conflicts, checks } = x;
  if (requested) return ["Review", "accent"];
  const [first, ...more] = [checks === "failed" && "Checks failed", review === "CHANGES_REQUESTED" && "Changes requested",
    conflicts && "Conflicts"].filter(Boolean);
  if (first) return [more.length ? `${first} +${more.length}` : first, "ansi1"];
  if (draft) return ["Draft", "dim"];
  if (inTab(x, "ready")) return ["Ready to merge", "ansi2"];
  if (checks === "running") return ["Checks running", "dim"];
  if (review === "APPROVED") return ["Approved", "ansi2"];
  if (review === "REVIEW_REQUIRED") return ["Waiting for review", "dim"];
  return checks === "passed" ? ["Checks passed", "ansi2"] : ["No review", "dim"];
}
