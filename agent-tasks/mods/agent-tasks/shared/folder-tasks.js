// The tasks of the focused folder's repo, for the panels and the board.

import { checking, exec } from "herdr";
import { parseWorktrees } from "./checkouts.js";
import { visible } from "./herdr.js";
import { errorOf, failedRun } from "./shell.js";
import { isDue } from "./show.js";
import { SCRIPT, byStatus, parseOutput } from "./task-files.js";

const NO_REPO = "Not in a git repo";

export class FolderTasks {
  // Poll is in milliseconds. Where gives the folder and its machine, as { cwd, on }, or null. OnRead runs after a read
  // that changed something.
  constructor(panel, poll, where, onRead = () => {}) {
    this.panel = panel;
    this.poll = poll;
    this.where = where;
    this.onRead = onRead;
    this.readAt = 0;
    this.clear();
  }

  clear() {
    this.output = null;
    this.error = null;
    this.tasks = null;
    this.checkouts = [];
  }

  folder() { const { cwd, on } = this.where() ?? {}; return cwd ? JSON.stringify([on, cwd]) : null; }

  // Null until they are read, and outside a git repo.
  list() { return this.shown === this.folder() ? this.tasks : null; }

  // Whether the answer for this folder is known, also when it is an error.
  isRead() { const at = this.folder(); return !at || (this.shown === at && Boolean(this.tasks || this.error)); }

  // What to show without tasks.
  message() {
    if (!this.folder()) return NO_REPO;
    return this.isRead() ? this.error ?? "No tasks in this repo" : "Loading tasks…";
  }

  // Until the next read, for a task that was just moved away.
  drop(dir) { this.tasks = this.tasks?.filter((x) => x.dir !== dir) ?? null; }

  // For a panel's render.
  follow(cx) { if (visible(this.panel) && isDue(this.folder(), this.shown, this.readAt, this.poll)) this.read(cx); }

  read(cx) {
    const at = this.folder();
    if (checking() || !visible(this.panel) || !at || this.reading === at) return;
    if (at !== this.shown) { this.shown = at; this.clear(); }
    this.reading = at;
    this.readAt = Date.now();
    const [on, cwd] = JSON.parse(at);
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", SCRIPT], { cwd, on }).catch(failedRun);
      if (this.reading === at) this.reading = null;
      if (this.shown !== at) return;
      const output = r.code === 0 ? r.stdout : null;
      const error = r.code === 0 ? null : r.code === 3 ? NO_REPO : `Cannot read tasks: ${errorOf(r)}`;
      if (output === this.output && error === this.error) return;
      this.output = output;
      this.error = error;
      this.tasks = output === null ? null : byStatus(parseOutput(output));
      this.checkouts = output === null ? [] : parseWorktrees(output);
      this.onRead();
      cx.notify();
    });
  }
}
