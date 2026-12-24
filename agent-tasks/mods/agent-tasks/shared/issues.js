// Finds the Linear issue that a key, a label or a pull request is about. An issue's identity is its uuid. Its key, id,
// changes when it moves to another team, and previous has the keys it had before. Data is shared("status.linear").
// No Herdr imports, so `node --test agent-tasks/tests/shared/issues.test.mjs` can run it.

import { pullId } from "./agent.js";

// Whether a name is this issue's: its UUID, its key or an old key. Shared state outlives an update, so an issue can still
// miss the first and the last.
export const isIssue = (issue, name) => Boolean(name) && [issue.uuid, issue.id, ...issue.previous ?? []].includes(name);

// The issue with a key, now or before, or null.
export const issueByKey = (data, key) => [...data?.named ?? [], ...data?.issues ?? []].find((x) => isIssue(x, key)) ?? null;

// The issue with a key when the Linear panel lists it, or null: that has only the person's open ones.
export const listedIssue = (data, key) => issueByKey({ issues: data?.issues }, key);

// What looks like an issue key in a branch's name or a title. So does utf-8, so only one that Linear knows counts.
export const keysIn = (text) => (text?.match(/(?<![a-z0-9])[a-z][a-z0-9]*-\d+(?![a-z0-9])/gi) ?? []).map((x) => x.toUpperCase());

// A pull request's issue as { issue, by }, or null: by "attachment" when Linear links it to one, else by the key in its
// "branch", else in its "title". Linked to several, it is the one in the branch, else in the title, else the first.
export function pullIssue({ url, branch, title }, data) {
  const id = pullId(url), keys = [["branch", branch], ["title", title]].flatMap(([by, text]) => keysIn(text).map((key) => ({ key, by })));
  const linked = (data?.attached ?? []).filter((x) => x.pull === id).map((x) => x.issue);
  if (linked.length) return { issue: keys.map(({ key }) => linked.find((x) => isIssue(x, key))).find(Boolean) ?? linked[0], by: "attachment" };
  return keys.map(({ key, by }) => ({ issue: issueByKey(data, key), by })).find((x) => x.issue) ?? null;
}

// An issue's pull request as { name, url }, or null: an open one that Linear links to it, else an open one with its key,
// else any that Linear links, such as a merged one. Pulls are the open ones, from listed in pulls/pulls.js.
export function issuePull(issue, pulls, data) {
  const links = (data?.attached ?? []).filter((x) => isIssue(x.issue, issue.id));
  const open = pulls.find((x) => links.some((link) => link.pull === pullId(x.url)))
    ?? pulls.find((x) => isIssue(pullIssue(x, data)?.issue ?? {}, issue.id));
  if (open) return { name: `${open.repo}#${open.number}`, url: open.url };
  // Links that were saved before an update have no address.
  const link = links.find((x) => x.url);
  return link ? { name: link.pull, url: link.url } : null;
}
