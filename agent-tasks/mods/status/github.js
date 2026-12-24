// Reads a branch's pull request and its checks for the status mod.
// No Herdr imports, so `node --test github.test.mjs` can run it.

// The pull request of the checkout's branch. Mods don't run in a shell, so direnv's hook never sets the folder's
// GH_TOKEN for them. Plain gh when direnv is missing or the folder's .envrc isn't allowed.
const GH = "gh pr view --json number,url,state,statusCheckRollup";
export const PR = `direnv exec . true 2>/dev/null && exec direnv exec . ${GH}
exec ${GH}`;

const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];

// PR's output as { number, url, state }. State is merged or closed, else its checks: failed, running, passed,
// or null without checks. A check that ran again counts once, with its last run.
export function parsePr(output) {
  const { number, url, state, statusCheckRollup } = JSON.parse(output);
  if (state !== "OPEN") return { number, url, state: state.toLowerCase() };
  const last = new Map();
  for (const check of statusCheckRollup ?? []) {
    const id = JSON.stringify([check.workflowName, check.name ?? check.context]), old = last.get(id);
    if (!old || (check.startedAt ?? "") >= (old.startedAt ?? "")) last.set(id, check);
  }
  // Actions checks have a status and a conclusion, commit statuses from other CI only a state.
  const results = [...last.values()].map((c) => {
    if (c.status ? c.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(c.state)) return "running";
    return PASSED.includes(c.status ? c.conclusion : c.state) ? "passed" : "failed";
  });
  return { number, url, state: ["failed", "running", "passed"].find((x) => results.includes(x)) ?? null };
}

// What is known of a branch after a read, as { value, at }: its pull request, or null when it has none, and when gh
// last answered. A failed read, such as without a network, says nothing new, so the last stays. Result is exec's for
// PR, or null when it didn't run or timed out.
export function prAfter(result, last, now = Date.now()) {
  if (result?.code === 0) { try { return { value: parsePr(result.stdout), at: now }; } catch { return last; } }
  return /no pull requests found/i.test(result?.stderr ?? "") ? { value: null, at: now } : last;
}
