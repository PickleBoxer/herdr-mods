// Reads Linear issues for the status mod: your open ones, and the ones named by key.
// No Herdr imports, so `node --test agent-tasks/tests/status/linear.test.mjs` can run it.

// Named issues come from a filter, not issue(id:), because one unknown key there fails the whole request.
const FIELDS = "nodes { identifier title url branchName priority state { name type } }";
const QUERY = `query ($named: IssueFilter, $any: Boolean!) {
  viewer { assignedIssues(first: 100, filter: { state: { type: { nin: ["completed", "canceled", "duplicate"] } } }) { ${FIELDS} pageInfo { hasNextPage } } }
  issues(first: 100, includeArchived: true, filter: $named) @include(if: $any) { ${FIELDS} }
}`;

// The key goes to curl through stdin, because other users can see a program's arguments.
const FETCH = String.raw`
[ -n "$LINEAR_API_KEY" ] || exit 3
printf 'header = "Authorization: %s"\n' "$LINEAR_API_KEY" |
  curl -q -sS -m 20 -K - -H 'Content-Type: application/json' --data "$1" https://api.linear.app/graphql`;

// Mods don't run in a shell, so direnv's hook never sets the folder's LINEAR_API_KEY for them. The plain
// environment when direnv is missing or the folder's .envrc isn't allowed. Exits with 3 without a key.
const SCRIPT = `direnv exec . true 2>/dev/null && exec direnv exec . sh -c "$1" sh "$2"
exec sh -c "$1" sh "$2"`;

// The arguments of sh that read your open issues and those with these keys (ENG-123).
export function linearArgs(ids = []) {
  const teams = new Map();
  for (const id of ids) {
    const [, team, number] = id.match(/^([A-Z][A-Z0-9]*)-(\d{1,9})$/) ?? [];
    if (team) teams.set(team, [...(teams.get(team) ?? []), Number(number)]);
  }
  const or = [...teams].map(([team, numbers]) => ({ team: { key: { eq: team } }, number: { in: numbers } }));
  return ["-c", SCRIPT, "sh", FETCH, JSON.stringify({ query: QUERY, variables: { named: { or }, any: or.length > 0 } })];
}

const issue = ({ identifier, title, url, branchName, priority, state }) =>
  ({ id: identifier, title, url, branch: branchName, priority, state: state.name, type: state.type });

// What linearArgs printed as { key, issues, named, more, error }. Issues are your open ones, named the ones asked for by
// key. More is whether you have open issues beyond the first 100. Key is false without a LINEAR_API_KEY; issues, named and more are null on an error.
export function parseLinear({ code, stdout, stderr }) {
  if (code === 3) return { key: false, issues: [], named: [], more: false, error: null };
  const failed = (error) => ({ key: true, issues: null, named: null, more: null, error });
  if (code !== 0) return failed(stderr.trim().split("\n").at(-1) || `exit code ${code}`);
  let answer;
  try { answer = JSON.parse(stdout); } catch { return failed("Linear's answer isn't JSON"); }
  const error = answer.errors?.[0];
  if (error) return failed(error.extensions?.userPresentableMessage ?? error.message);
  const { nodes, pageInfo } = answer.data?.viewer?.assignedIssues ?? {};
  if (!nodes) return failed("Linear's answer has no issues");
  return {
    key: true, error: null, issues: nodes.map(issue), named: (answer.data.issues?.nodes ?? []).map(issue),
    more: pageInfo?.hasNextPage ?? false,
  };
}
