// Finds the Linear issue that a key, a label or a pull request is about. An issue's identity is its uuid. Its key, id,
// changes when it moves to another team, and previous has the keys it had before. Data is shared("status.linear").
// No Herdr imports, so `node --test agent-tasks/tests/shared/issues.test.mjs` can run it.

import { pullId } from "./agent.js";

// Whether a name is this issue's: its UUID, its key or an old key. Shared state outlives an update, so an issue can still
// miss the first and the last.
export const isIssue = (issue, name) => Boolean(name) && [issue.uuid, issue.id, ...issue.previous ?? []].includes(name);

// The issue with a key, now or before, or null.
export const issueByKey = (data, key) => [...data?.named ?? [], ...data?.issues ?? []].find((x) => isIssue(x, key)) ?? null;

// What looks like an issue key in a branch's name. So does utf-8, so only one that Linear knows counts.
export const branchKeys = (branch) => (branch?.match(/(?<![a-z0-9])[a-z][a-z0-9]*-\d+(?![a-z0-9])/gi) ?? []).map((x) => x.toUpperCase());

// A pull request's issue as { issue, by }, or null: by "attachment" when Linear links it to one, else by the key in its
// "branch". Linked to several, it is the one in the branch, else the first.
export function pullIssue({ url, branch }, data) {
  const id = pullId(url), keys = branchKeys(branch);
  const linked = (data?.attached ?? []).filter((x) => x.pull === id).map((x) => x.issue);
  if (linked.length) return { issue: linked.find((x) => keys.some((key) => isIssue(x, key))) ?? linked[0], by: "attachment" };
  const issue = keys.map((key) => issueByKey(data, key)).find(Boolean);
  return issue ? { issue, by: "branch" } : null;
}
