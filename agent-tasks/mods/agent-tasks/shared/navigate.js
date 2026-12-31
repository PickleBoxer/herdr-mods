// Goes to a panel, the board, an agent's terminal, an issue or a pull request.

import { appHome, checking, focused, layout, notify, readTextFile, run, setShared, shared } from "herdr";
import { listedIssue } from "./issues.js";
import { listed } from "./pulls.js";
import { activeIn, shownIn, stepsTo, stepsToScheduled } from "./show.js";

const SHOW = "agent-tasks.show";

export const hasPanel = (panel) => stepsTo(layout(), panel) !== null;

export function showPanel(panel, pick) {
  const steps = stepsTo(layout(), panel);
  if (!steps) return false;
  setShared(SHOW, { panel, pick });
  for (const [name, args] of steps) run(name, args);
  return true;
}

// The stack in layouts/tasks.json that shows the terminals, the board or the page of scheduled-tasks.
const STACK = "main-stack", TERMINALS = "main";

export const panelShown = (panel) => shownIn(layout(), panel) === true;

// The focused pane gets the keyboard back from the board or the page.
function showTerminals() {
  if ((activeIn(layout(), STACK) ?? TERMINALS) === TERMINALS) return;
  run("layout.select", { stack: STACK, child: TERMINALS });
  const pane = focused()?.pane;
  if (pane) run("pane.focus", { pane });
}

export function switchBoard() {
  if (panelShown("board")) showTerminals();
  else for (const [name, args] of stepsTo(layout(), "board") ?? []) run(name, args);
}

// Scheduled-tasks is optional, and Herdr can't show its page without the mod.
export async function switchScheduled() {
  if (activeIn(layout(), STACK) === "scheduled") {
    showTerminals();
    return;
  }
  const installed = await readTextFile(`${appHome()}/mods/scheduled-tasks/mod.json`).catch(() => null) !== null;
  if (!installed) notify({ title: "The mod scheduled-tasks is not installed", level: "error" });
  else for (const [name, args] of stepsToScheduled(layout()) ?? []) run(name, args);
}

// The board or the page can hide the terminal of an agent that already has the focus.
export function goToAgent(address) {
  showTerminals();
  run("agent.focus", { terminal: address });
}

export function openIssue(cx, key, url) {
  const issue = listedIssue(shared("status.linear"), key);
  if (!issue || !showPanel("linear", issue.uuid)) cx.open_url(url);
}

export function openPull(cx, url) {
  if (!listed(shared("status.pulls")).some((x) => x.url === url) || !showPanel("pulls", url)) cx.open_url(url);
}

// For a panel's render. Picked gets what a link asked the panel to pick.
export function takePick(cx, panel, picked) {
  if (checking() || shared(SHOW)?.panel !== panel) return;
  cx.spawn(async (cx) => {
    const asked = shared(SHOW);
    if (asked?.panel !== panel) return;
    setShared(SHOW, null);
    picked(asked.pick);
    cx.notify();
  });
}
