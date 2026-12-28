// Shows the view that the prop panel names.

import { View } from "gpui-kit";
import { props } from "herdr";
import Board from "./board/board.js";
import Linear from "./linear/panel.js";
import Pulls from "./pulls/panel.js";
import AgentSettings from "./settings/dialog.js";
import Status from "./status/status.js";
import Tasks from "./tasks/panel.js";

const PANELS = { tasks: Tasks, linear: Linear, pulls: Pulls, settings: AgentSettings, status: Status, board: Board };

export default class AgentTasks extends View {
  init(_props, cx) {
    const name = props()?.panel ?? "tasks", Panel = PANELS[name];
    if (!Panel) throw new Error(`agent-tasks has no panel "${name}". Use one of: ${Object.keys(PANELS).join(", ")}`);
    this.panel = new Panel();
    this.panel.init(cx);
  }

  render(cx) { return this.panel.render(cx); }
}
