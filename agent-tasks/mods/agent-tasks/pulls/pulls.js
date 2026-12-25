// Lists and filters pull requests for the PRs panel, from the status view's data (shared "status.pulls").
// No Herdr imports, so `node --test agent-tasks/tests/pulls/pulls.test.mjs` can run it.

// Your own pull requests, then the ones that request your review, which have requested set.
export const listed = (data) => !data ? [] : [
  ...data.mine.pulls.map((x) => ({ ...x, requested: false })), ...data.reviews.pulls.map((x) => ({ ...x, requested: true }))];

// Those of these repos (owner/name, lowercase), also when a repo is only the fork that a pull request comes from.
// And the one with the address linked, which another panel asked for: an issue's can be in another repo.
export const inRepos = (pulls, repos, linked = null) => pulls.filter((x) => (linked && x.url === linked) || [x.repo, x.source].some((r) => r && repos?.includes(r.toLowerCase())));

export const TABS = [["all", "All"], ["needs", "Needs you"], ["reviews", "Reviews"], ["ready", "Ready"]];

// Needs you and Ready are only for your own: the author fixes and merges the ones you review.
export function inTab({ requested, draft, review, conflicts, checks }, tab) {
  if (tab === "all") return true;
  if (tab === "reviews" || requested) return requested && tab === "reviews";
  if (tab === "needs") return checks === "failed" || review === "CHANGES_REQUESTED" || conflicts;
  return review === "APPROVED" && checks === "passed" && !conflicts && !draft;
}

// The tab's pull requests with every word of the text in their repo, number, title, author or branch.
export function filtered(pulls, tab, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return pulls.filter((x) => inTab(x, tab)
    && words.every((word) => `${x.repo}#${x.number} ${x.title} ${x.author} ${x.branch}`.toLowerCase().includes(word)));
}

// The one whose details show: the picked one, else the first. None when the person closed them (null).
export const shownPull = (list, picked) => picked === null ? null : list.find((x) => x.url === picked) ?? list[0] ?? null;

// The number, after the repo's name when the panel has pull requests of several repos.
export const nameOf = ({ repo, number }, pulls) => `${pulls.some((x) => x.repo !== repo) ? repo.split("/")[1] : ""}#${number}`;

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

const CHECKS = {
  failed: { icon: "x", color: "ansi1", text: "Checks failed" }, running: { icon: "spinner", color: "working", text: "Checks running" },
  passed: { icon: "check", color: "ansi2", text: "Checks passed" },
};
const REVIEW = { APPROVED: { icon: "check", color: "ansi2", text: "Approved" }, CHANGES_REQUESTED: { icon: "x", color: "ansi1", text: "Changes requested" } };

// Every state for the details, as { icon, color, text } with one of Herdr's icons and the name of a theme color.
export const states = ({ requested, author, draft, review, conflicts, checks }) => [
  CHECKS[checks], requested && { icon: "clock", color: "accent", text: `Review for ${author}` }, draft && { icon: "square-pen", color: "muted", text: "Draft" },
  REVIEW[review] ?? (!requested && !draft && { icon: "clock", color: "muted", text: review === "REVIEW_REQUIRED" ? "Waiting for review" : "No review" }),
  conflicts && { icon: "git-compare", color: "ansi1", text: "Conflicts" }].filter(Boolean);

// A line for each search that found more than it read.
export function cut(data) {
  if (!data) return [];
  const { mine, reviews } = data;
  return [
    mine.count > mine.pulls.length && `Only ${mine.pulls.length} of your ${mine.count} open pull requests in all repos are read, so some can be missing here.`,
    reviews.count > reviews.pulls.length && `Only ${reviews.pulls.length} of the ${reviews.count} review requests in all repos are read, so some can be missing here.`,
  ].filter(Boolean);
}

// Why there are no pull requests of the folder's repos to show. Repos is undefined until they are read, and null when
// that failed. Null after an error, because the panel shows that itself.
export function message(data, repos) {
  if (data?.error) return null;
  if (!data || (listed(data).length && repos === undefined)) return "Loading pull requests…";
  if (repos === null) return "Cannot read this folder's repos";
  return repos?.length === 0 ? "No repo with a remote in this folder" : "No open pull requests or review requests in this repo";
}
