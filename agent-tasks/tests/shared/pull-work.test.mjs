import assert from "node:assert/strict";
import { test } from "node:test";
import { herdr } from "../fake-herdr.mjs";

const { PullWork } = await import("../../mods/agent-tasks/shared/pull-work.js");

const PULL = { url: "https://github.com/acme/shop/pull/42", repo: "acme/shop", source: "acme/shop", number: 42, branch: "export" };
const CHECKOUT = { path: "/shop", branch: "export", rebasing: false, from: "/shop", remotes: ["acme/shop"], upstream: null };

// Agents are { address, tab, cwd, labels }. Tab "here" is in the shown space, on machine on, and "away" in one on vps.
function agentOf(agents, on = null) {
  herdr.spaces = () => [{ id: "s1", machine: on, active: true, tabs: [{ id: "here" }] }, { id: "s2", machine: "vps", tabs: [{ id: "away" }] }];
  herdr.panes = () => agents.filter((x) => x.tab).map(({ address, tab, cwd }) => ({ pane: `p-${address}`, tab, cwd }));
  herdr.agents = () => agents.map(({ address, tab }) => ({ address, status: "working", since: 1, pane: tab ? `p-${address}` : null }));
  herdr.terminals = () => agents.map(({ address, labels }) => ({ address, labels }));
  const work = new PullWork("pulls", 1000, { list: () => [], checkouts: [] });
  work.checkouts = [CHECKOUT];
  const { agent } = work.of(PULL);
  return agent && [agent.address, agent.by];
}

test("finds the agent of a pull request by its label, else by its folder", () => {
  assert.deepEqual(agentOf([{ address: "t1", tab: "here", cwd: "/shop" }]), ["t1", "folder"]);
  assert.deepEqual(agentOf([{ address: "t1", tab: "here", cwd: "/shop" }, { address: "t2", tab: "here", cwd: "/x", labels: { pull: "acme/shop#42" } }]),
    ["t2", "label"]);
});

test("leaves out agents on other machines, and those without a pane", () => {
  assert.equal(agentOf([{ address: "vps/t1", tab: "away", cwd: "/shop" }]), null);
  assert.deepEqual(agentOf([{ address: "vps/t1", tab: "here", cwd: "/shop" }], "vps"), ["vps/t1", "folder"]);
  assert.equal(agentOf([{ address: "t1", tab: null, cwd: null, labels: { pull: "acme/shop#42" } }]), null);
});

// Its folder is on the other machine, so the same path here is not where it works.
test("goes by the agent's own machine, not by its space's", () => {
  assert.equal(agentOf([{ address: "vps/t1", tab: "here", cwd: "/shop" }]), null);
});
