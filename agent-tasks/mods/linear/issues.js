// Groups Linear issues for the Linear panel.
// No Herdr imports, so `node --test issues.test.mjs` can run it.

const TYPES = ["started", "unstarted", "triage", "backlog"];
const rank = (type) => TYPES.includes(type) ? TYPES.indexOf(type) : TYPES.length;

// [{ state, issues }], started states first and backlog last, in each the most urgent first. Priority 0 is none.
export function byState(issues) {
  const groups = new Map();
  for (const issue of issues.toSorted((a, b) => rank(a.type) - rank(b.type) || (a.priority || 5) - (b.priority || 5))) {
    if (!groups.has(issue.state)) groups.set(issue.state, []);
    groups.get(issue.state).push(issue);
  }
  return [...groups].map(([state, issues]) => ({ state, issues }));
}
