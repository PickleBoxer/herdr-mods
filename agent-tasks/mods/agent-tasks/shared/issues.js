// Finds the Linear issue that a key, a label or a pull request is about.
// No Herdr imports, so node can test it.
//
// An issue's id is its key, which changes when it moves to another team, and previous has the keys it had before. Data
// is shared("status.linear").

import { pullId } from "./pulls.js";

// Shared state outlives an update, so an issue can still miss uuid and previous.
export const isIssue = (issue, name) => Boolean(name) && [issue.uuid, issue.id, ...issue.previous ?? []].includes(name);

export const issueByKey = (data, key) => [...data?.named ?? [], ...data?.issues ?? []].find((x) => isIssue(x, key)) ?? null;

export const listedIssue = (data, key) => issueByKey({ issues: data?.issues }, key);

// Text such as utf-8 looks like a key too, so only one that Linear knows counts.
export const keysIn = (text) => (text?.match(/(?<![a-z0-9])[a-z][a-z0-9]*-\d+(?![a-z0-9])/gi) ?? []).map((x) => x.toUpperCase());

// Returns { issue, by }, or null. By is "attachment", "branch" or "title".
export function pullIssue({ url, branch, title }, data) {
  const id = pullId(url), keys = [["branch", branch], ["title", title]].flatMap(([by, text]) => keysIn(text).map((key) => ({ key, by })));
  const linked = (data?.attached ?? []).filter((x) => x.pull === id).map((x) => x.issue);
  if (linked.length) return { issue: keys.map(({ key }) => linked.find((x) => isIssue(x, key))).find(Boolean) ?? linked[0], by: "attachment" };
  return keys.map(({ key, by }) => ({ issue: issueByKey(data, key), by })).find((x) => x.issue) ?? null;
}
