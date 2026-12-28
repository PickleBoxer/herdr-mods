// Lists and filters pull requests for the PRs panel.
// No Herdr imports, so node can test it.

import { inTab, listed } from "../shared/pulls.js";

// Repos are owner/name in lowercase. Linked is the address of the pull request that a link asked for.
export const inRepos = (pulls, repos, linked = null) => pulls.filter((x) => (linked && x.url === linked) || [x.repo, x.source].some((r) => r && repos?.includes(r.toLowerCase())));

export const TABS = [["all", "All"], ["needs", "Needs you"], ["reviews", "Reviews"], ["ready", "Ready"]];

export function filtered(pulls, tab, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return pulls.filter((x) => inTab(x, tab)
    && words.every((word) => `${x.repo}#${x.number} ${x.title} ${x.author} ${x.branch}`.toLowerCase().includes(word)));
}

export const shownPull = (list, picked) => picked === null ? null : list.find((x) => x.url === picked) ?? list[0] ?? null;

export const nameOf = ({ repo, number }, pulls) => `${pulls.some((x) => x.repo !== repo) ? repo.split("/")[1] : ""}#${number}`;

// Failed checks and conflicts don't change it, because the status in the row tells about them.
export const numberColor = ({ draft, unresolved, checks }) => draft ? "dim" : unresolved ? "ansi1" : checks === "running" ? "working" : "ansi2";

const CHECKS = {
  failed: { icon: "x", color: "ansi1", text: "Checks failed" }, running: { icon: "spinner", color: "working", text: "Checks running" },
  passed: { icon: "check", color: "ansi2", text: "Checks passed" },
};
const REVIEW = { APPROVED: { icon: "check", color: "ansi2", text: "Approved" }, CHANGES_REQUESTED: { icon: "x", color: "ansi1", text: "Changes requested" } };

export const states = ({ requested, author, draft, review, unresolved, conflicts, checks }) => [
  CHECKS[checks], requested && { icon: "clock", color: "accent", text: `Review for ${author}` }, draft && { icon: "square-pen", color: "muted", text: "Draft" },
  REVIEW[review] ?? (!requested && !draft && { icon: "clock", color: "muted", text: review === "REVIEW_REQUIRED" ? "Waiting for review" : "No review" }),
  unresolved > 0 && { icon: "comment", color: "ansi1", text: `${unresolved} unresolved comment${unresolved === 1 ? "" : "s"}` },
  conflicts && { icon: "git-compare", color: "ansi1", text: "Conflicts" }].filter(Boolean);

export function cut(data) {
  if (!data) return [];
  const { mine, reviews } = data;
  return [
    mine.count > mine.pulls.length && `Only ${mine.pulls.length} of your ${mine.count} open pull requests in all repos are read, so some can be missing here.`,
    reviews.count > reviews.pulls.length && `Only ${reviews.pulls.length} of the ${reviews.count} review requests in all repos are read, so some can be missing here.`,
  ].filter(Boolean);
}

// Repos is undefined until they are read, and null when that failed. Returns null after an error, because the panel
// shows that itself.
export function message(data, repos) {
  if (data?.error) return null;
  if (!data || (listed(data).length && repos === undefined)) return "Loading pull requests…";
  if (repos === null) return "Cannot read this folder's repos";
  return repos?.length === 0 ? "No repo with a remote in this folder" : "No open pull requests or review requests in this repo";
}
