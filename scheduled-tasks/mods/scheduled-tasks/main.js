// A placeholder until the panel is built, because Herdr needs a view in every mod.
import { View, div } from "gpui-kit";

export default class ScheduledTasks extends View {
  render() {
    return div().p(10).child("Use the agent-schedule script. There is no panel yet.");
  }
}
