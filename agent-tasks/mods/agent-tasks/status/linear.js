// Reads Linear issues for the status view: your open ones, the ones named by key, and those linked to pull requests.
// No Herdr imports, so `node --test agent-tasks/tests/status/linear.test.mjs` can run it.

import { pullId } from "../shared/agent.js";

// Named issues come from a filter, not issue(id:), because one unknown key there fails the whole request. The filter
// also finds an issue by a key it had before. Linked ones are read from the attachments, because an issue filter with
// both keys and attachments takes Linear more than 30 seconds. Your open issues come with their own GitHub links, so
// no addresses have to be sent for those.
const ISSUE = "id identifier previousIdentifiers title url branchName priority state { name type color }";
const QUERY = `query ($ids: [ID!], $urls: [String!]) {
  viewer { assignedIssues(first: 100, filter: { state: { type: { nin: ["completed", "canceled", "duplicate"] } } }) { nodes { ${ISSUE} attachments(first: 10, filter: { sourceType: { eq: "github" } }) { nodes { url } } } pageInfo { hasNextPage } } }
  issues(first: 200, includeArchived: true, filter: { id: { in: $ids } }) { nodes { ${ISSUE} } }
  attachments(first: 250, filter: { sourceType: { eq: "github" }, url: { in: $urls } }) { nodes { url issue { ${ISSUE} } } }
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

// The arguments of sh that read your open issues, those with these keys (ENG-123), now or before, and those linked to
// the pull requests with these addresses.
export function linearArgs(ids = [], urls = []) {
  const variables = { ids: ids.filter((x) => /^[A-Z][A-Z0-9]*-\d{1,9}$/.test(x)), urls };
  return ["-c", SCRIPT, "sh", FETCH, JSON.stringify({ query: QUERY, variables })];
}

// Id is the key, such as ENG-123, and uuid is Linear's id. Previous has the keys from before it moved to another team.
const issue = ({ id, identifier, previousIdentifiers, title, url, branchName, priority, state }) =>
  ({ id: identifier, uuid: id, previous: previousIdentifiers, title, url, branch: branchName, priority, state: state.name, type: state.type, color: state.color });

// What linearArgs printed as { key, issues, named, attached, more, error }. Issues are your open ones, named the ones
// asked for by key, and attached the ones linked to a pull request, as { pull, url, issue } with pull from pullId: those
// asked for by address and your open ones. More is whether you have open issues beyond the first 100. Key is false
// without a LINEAR_API_KEY. After an error, issues, named, attached and more are null.
export function parseLinear({ code, stdout, stderr }) {
  if (code === 3) return { key: false, issues: [], named: [], attached: [], more: false, error: null };
  const failed = (error) => ({ key: true, issues: null, named: null, attached: null, more: null, error });
  if (code !== 0) return failed(stderr.trim().split("\n").at(-1) || `exit code ${code}`);
  let answer;
  try { answer = JSON.parse(stdout); } catch { return failed("Linear's answer isn't JSON"); }
  const error = answer.errors?.[0];
  if (error) return failed(error.extensions?.userPresentableMessage ?? error.message);
  const { nodes, pageInfo } = answer.data?.viewer?.assignedIssues ?? {};
  if (!nodes) return failed("Linear's answer has no issues");
  const links = [...answer.data.attachments?.nodes ?? [], ...nodes.flatMap((x) => (x.attachments?.nodes ?? []).map(({ url }) => ({ url, issue: x })))];
  return {
    key: true, error: null, issues: nodes.map(issue), named: (answer.data.issues?.nodes ?? []).map(issue),
    attached: links.map((x) => ({ pull: pullId(x.url), url: x.url, issue: issue(x.issue) })).filter((x) => x.pull),
    more: pageInfo?.hasNextPage ?? false,
  };
}
