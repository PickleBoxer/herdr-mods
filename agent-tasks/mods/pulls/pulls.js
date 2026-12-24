// Lists pull requests for the PRs panel, from the status mod's data (shared "status.pulls").
// No Herdr imports, so `node --test pulls.test.mjs` can run it.

// Your own pull requests, then the ones that request your review, which have requested set.
export const listed = (data) => !data ? [] : [
  ...data.mine.pulls.map((x) => ({ ...x, requested: false })), ...data.reviews.pulls.map((x) => ({ ...x, requested: true }))];

// A line for each search that found more than it read.
export function cut(data) {
  if (!data) return [];
  const { mine, reviews } = data;
  return [
    mine.count > mine.pulls.length && `Only ${mine.pulls.length} of your ${mine.count} open pull requests are read.`,
    reviews.count > reviews.pulls.length && `Only ${reviews.pulls.length} of the ${reviews.count} review requests are read.`,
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
