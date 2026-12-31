// Reads the tasks from the agent-schedule script, for the page and for the row in the sidebar.

import { checking, home, shared, watchFolder } from "herdr";
import { SAVED, agentSchedule } from "../editor/script.js";

const MINUTE = 60_000;

export class Tasks {
  // Visible says whether the view shows, because a hidden one reads nothing. OnRead runs after each good read.
  constructor(cx, visible, onRead = () => {}) {
    this.list = null; // Null until the first read.
    this.error = null; // Why the last read failed.
    this.readAt = 0; // When the last read started. 0 makes the next render read.
    this.reading = false;
    this.watching = false;
    this.visible = visible;
    this.onRead = onRead;
    // Also shows a run whose runner died, a changed task file, and how long ago a run was.
    if (!checking()) cx.timer.every(MINUTE, (cx) => { if (visible()) this.read(cx); });
  }

  // For render.
  refresh(cx) {
    if (this.visible() && (Date.now() - this.readAt > MINUTE || shared(SAVED) > this.readAt)) this.read(cx);
  }

  read(cx) {
    if (checking() || this.reading) return;
    this.reading = true;
    this.readAt = Date.now();
    this.watch(cx);
    cx.spawn(async (cx) => {
      try {
        const r = await agentSchedule("list", "--json");
        if (r.code !== 0) throw new Error(r.stderr.trim() || `exit code ${r.code}`);
        this.list = JSON.parse(r.stdout);
        this.error = null;
        this.onRead();
      } catch (e) {
        this.error = e.message ?? String(e);
      }
      this.reading = false;
      cx.notify();
    });
  }

  // The script writes there when a run starts, changes or ends. The folder is missing before the first run, and the next
  // read tries again then.
  watch(cx) {
    if (this.watching) return;
    this.watching = true;
    cx.spawn(async (cx) => {
      try {
        for (;;) {
          await watchFolder(`${home()}/.local/state/agent-schedule`);
          this.readAt = 0;
          cx.notify();
        }
      } catch {
        this.watching = false;
      }
    });
  }
}
