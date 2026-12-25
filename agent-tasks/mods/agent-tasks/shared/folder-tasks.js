// The tasks of the focused folder's repo, for the Linear and PRs panels, which link to them.

import { checking, exec } from "herdr";
import { parseWorktrees } from "./checkouts.js";
import { visible } from "./herdr.js";
import { isDue } from "./show.js";
import { SCRIPT, byStatus, parseOutput } from "./task-files.js";

export class FolderTasks {
  // Panel is the one that reads them, every poll milliseconds while it shows. Where gives the folder and its machine, as
  // { cwd, on }, or null.
  constructor(panel, poll, where) {
    this.panel = panel;
    this.poll = poll;
    this.where = where;
    this.checkouts = []; // Of that repo.
    this.readAt = 0;
  }

  folder() { const { cwd, on } = this.where() ?? {}; return cwd ? JSON.stringify([on, cwd]) : null; }

  // Null until they are read, and outside a git repo.
  list() { return this.shown === this.folder() ? this.tasks ?? null : null; }

  // For a panel's render: reads them when the focus moved, or when they got old while the panel was hidden.
  follow(cx) { if (visible(this.panel) && isDue(this.folder(), this.shown, this.readAt, this.poll)) this.read(cx); }

  read(cx) {
    const at = this.folder();
    if (checking() || !visible(this.panel) || !at || this.reading === at) return;
    if (at !== this.shown) { this.shown = at; this.tasks = null; this.checkouts = []; }
    this.reading = at;
    this.readAt = Date.now();
    const [on, cwd] = JSON.parse(at);
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", SCRIPT], { cwd, on }).catch(() => null);
      if (this.reading === at) this.reading = null;
      if (this.shown !== at) return;
      const ok = r?.code === 0, tasks = ok ? byStatus(parseOutput(r.stdout)) : null, checkouts = ok ? parseWorktrees(r.stdout) : [];
      if (JSON.stringify([tasks, checkouts]) === JSON.stringify([this.tasks, this.checkouts])) return;
      this.tasks = tasks;
      this.checkouts = checkouts;
      cx.notify();
    });
  }
}
