// The whole message that an agent gets for a prompt, for a made-up task or pull request.
// No Herdr imports, so node can test it.

import { jobTab, jobsFor } from "../shared/pull-jobs.js";
import { startTab } from "../shared/task-agents.js";

const KNOWN = [{ key: "claude", installed: true, run: ["claude"] }];
const TASK = { title: "Export orders", slug: "order-export", dir: "/shop/.agents/tasks/order-export", checkout: "/shop", steps: [{}] };
// Every job applies to it.
const PULL = { url: "https://github.com/acme/shop/pull/42", title: "Export orders",
  checks: "failed", review: "CHANGES_REQUESTED", unresolved: 1, conflicts: true };

// Id is the prompt's, and typed the text in its field. As when it is saved, an empty one means the default.
export function exampleMessage(id, typed) {
  const text = typed.trim(), settings = { prompts: text ? { [id]: text } : {} };
  const job = jobsFor(PULL, []).find((x) => x.id === id);
  return (job ? jobTab(job, PULL, { path: "/shop" }, KNOWN, settings) : startTab(TASK, KNOWN, settings)).task;
}
