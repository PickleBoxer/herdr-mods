// Goes to a panel, the board, an agent's terminal, an issue or a pull request.

import { checking, focused, layout, run, setShared, shared } from "herdr";
import { openUrl } from "./herdr.js";
import { listedIssue } from "./issues.js";
import { listed } from "./pulls.js";
import { shownIn, stepsTo } from "./show.js";

const SHOW = "agent-tasks.show";

export const hasPanel = (panel) => stepsTo(layout(), panel) !== null;

export function showPanel(panel, pick) {
  const steps = stepsTo(layout(), panel);
  if (!steps) return false;
  setShared(SHOW, { panel, pick });
  for (const [name, args] of steps) run(name, args);
  return true;
}

// The stack in layouts/tasks.json that shows either the terminals or the board.
const STACK = "main-stack";

export const panelShown = (panel) => shownIn(layout(), panel) === true;

// The focused pane gets the keyboard back from the board.
function showTerminals() {
  if (!panelShown("board")) return;
  run("layout.select", { stack: STACK, child: "main" });
  const pane = focused()?.pane;
  if (pane) run("pane.focus", { pane });
}

export function switchBoard() {
  if (panelShown("board")) showTerminals();
  else for (const [name, args] of stepsTo(layout(), "board") ?? []) run(name, args);
}

// The board can hide the terminal of an agent that already has the focus.
export function goToAgent(address) {
  showTerminals();
  run("agent.focus", { terminal: address });
}

export function openIssue(key, url) {
  const issue = listedIssue(shared("status.linear"), key);
  if (!issue || !showPanel("linear", issue.uuid)) openUrl(url);
}

export function openPull(url) {
  if (!listed(shared("status.pulls")).some((x) => x.url === url) || !showPanel("pulls", url)) openUrl(url);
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
