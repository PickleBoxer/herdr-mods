// Lists and filters pull requests for the PRs panel, from the status mod's data (shared "status.pulls").
// No Herdr imports, so `node --test pulls.test.mjs` can run it.

// Your own pull requests, then the ones that request your review, which have requested set.
export const listed = (data) => !data ? [] : [
  ...data.mine.pulls.map((x) => ({ ...x, requested: false })), ...data.reviews.pulls.map((x) => ({ ...x, requested: true }))];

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

// As [text, name of a theme color]. Without a review or checks there is none.
export const REVIEW = { APPROVED: ["Approved", "ansi2"], CHANGES_REQUESTED: ["Changes requested", "ansi1"], REVIEW_REQUIRED: ["Review required", "muted"] };
export const CHECKS = { failed: ["Failed", "ansi1"], running: ["Running", "working"], passed: ["Passed", "ansi2"] };

// What a row says after the number, the same way.
export const facts = ({ requested, author, draft, conflicts, review, checks }) => [
  requested && [`Review for ${author}`, "accent"], draft && ["Draft", "dim"], conflicts && ["Conflicts", "ansi1"],
  review !== "REVIEW_REQUIRED" && REVIEW[review], CHECKS[checks]].filter(Boolean);

// A line for each search that found more than it read.
export function cut(data) {
  if (!data) return [];
  const { mine, reviews } = data;
  return [
    mine.count > mine.pulls.length && `Only ${mine.pulls.length} of your ${mine.count} open pull requests are read, and the filter only searches those.`,
    reviews.count > reviews.pulls.length && `Only ${reviews.pulls.length} of the ${reviews.count} review requests are read, and the filter only searches those.`,
  ].filter(Boolean);
}

// Why the list is empty, or null when it isn't. The panel shows an error itself.
export function message(data) {
  if (!data) return "Loading pull requests…";
  return data.error || listed(data).length ? null : "No open pull requests or review requests";
}

// How long ago a time in ms was: "just now", "5m ago", "3h ago".
export function ago(ms, now = Date.now()) {
  const m = Math.floor((now - ms) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
}
