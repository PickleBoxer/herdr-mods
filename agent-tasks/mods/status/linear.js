// Reads your open Linear issues for the status mod.
// No Herdr imports, so `node --test linear.test.mjs` can run it.

const QUERY = `{ viewer { assignedIssues(first: 100, filter: { state: { type: { nin: ["completed", "canceled", "duplicate"] } } }) {
  nodes { identifier title url branchName priority state { name type } } } } }`;

// The key goes to curl through stdin, because other users can see a program's arguments.
const FETCH = String.raw`
[ -n "$LINEAR_API_KEY" ] || exit 3
printf 'header = "Authorization: %s"\n' "$LINEAR_API_KEY" |
  curl -q -sS -m 20 -K - -H 'Content-Type: application/json' --data "$1" https://api.linear.app/graphql`;

// Mods don't run in a shell, so direnv's hook never sets the folder's LINEAR_API_KEY for them. The plain
// environment when direnv is missing or the folder's .envrc isn't allowed. Exits with 3 without a key.
const SCRIPT = `direnv exec . true 2>/dev/null && exec direnv exec . sh -c "$1" sh "$2"
exec sh -c "$1" sh "$2"`;

export const LINEAR = ["-c", SCRIPT, "sh", FETCH, JSON.stringify({ query: QUERY })];

// A finished LINEAR as { key, issues, error }. Key is false without a LINEAR_API_KEY; issues is null on an error.
export function parseLinear({ code, stdout, stderr }) {
  if (code === 3) return { key: false, issues: [], error: null };
  const failed = (error) => ({ key: true, issues: null, error });
  if (code !== 0) return failed(stderr.trim().split("\n").at(-1) || `exit code ${code}`);
  let answer;
  try { answer = JSON.parse(stdout); } catch { return failed("Linear's answer isn't JSON"); }
  const error = answer.errors?.[0];
  if (error) return failed(error.extensions?.userPresentableMessage ?? error.message);
  const nodes = answer.data?.viewer?.assignedIssues?.nodes;
  if (!nodes) return failed("Linear's answer has no issues");
  return { key: true, error: null, issues: nodes.map(({ identifier, title, url, branchName, priority, state }) =>
    ({ id: identifier, title, url, branch: branchName, priority, state: state.name, type: state.type })) };
}
