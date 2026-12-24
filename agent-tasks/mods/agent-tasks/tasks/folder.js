// The tasks of the focused folder's repo, for the panels that link to them.

import { checking, exec, window } from "herdr";
import { parseWorktrees } from "../shared/checkouts.js";
import { SCRIPT, byStatus, parseOutput } from "./tasks.js";

export class FolderTasks {
  // Where gives the folder and its machine, as { cwd, on }, or null.
  constructor(where) {
    this.where = where;
    this.checkouts = []; // Of that repo.
  }

  folder() { const { cwd, on } = this.where() ?? {}; return cwd ? JSON.stringify([on, cwd]) : null; }

  // Null until they are read, and outside a git repo.
  list() { return this.shown === this.folder() ? this.tasks ?? null : null; }

  // For a panel's render: reads them when the focus moved.
  follow(cx) { if (this.folder() !== this.shown) this.read(cx); }

  read(cx) {
    const at = this.folder();
    if (checking() || window()?.visible === false || !at || this.reading === at) return;
    if (at !== this.shown) { this.shown = at; this.tasks = null; this.checkouts = []; }
    this.reading = at;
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
