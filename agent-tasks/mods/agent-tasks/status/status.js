// Reads what several views show and shares it, so each of them doesn't ask on its own. Draws nothing yet.
// It only runs while a layout shows it: layouts/tasks.json has it in the bottom row.
//
//   shared("status.linear")   { key, issues, named, attached, more, error, at, cwd, on }: Linear issues, read with the key of the
//                             focused folder, cwd on machine on. At is when Linear last
//                             answered. Null until the first read there. See parseLinear in linear.js.
//   shared("status.linear.want")   { at, ids }: set by a view to get the issues with these keys in named. At is
//                             the folder they are for, as JSON.stringify([machine, folder]).
//   shared("status.linear.want.pulls")   { at, ids, urls }: the same, set by the PRs panel, with the addresses of the
//                             pull requests to get the linked issues of in attached. Those of your open issues are always there.
//   shared("status.github")   the pull requests by branch, each { number, url, state, conflicts, folder } or null. A branch is
//                             JSON.stringify([machine, checkout, branch]). See parseBranch in github.js.
//   shared("status.github.at")   when gh last answered, by branch.
//   shared("status.github.want")   the branches to read, set by the view that shows them.
//   shared("status.pulls")   { mine, reviews, error, at, cwd, on }: your open pull requests and those that request your
//                             review, from all repos, read with the gh account of the focused folder. Null until
//                             the first read there. See pullsAfter in github.js.
//   shared("status.settings")   { prompts, agent, flags, args, editBeforeStart, error, file, saved, failed }: what the
//                             person changed in the settings dialog, from agent-tasks.json in Herdr's folder. Saved is the at of the last
//                             update that was written, failed the { at, error } of the last one that wasn't. After an
//                             error, the rest are the last good ones. See parseSettings in settings.js.
//   shared("status.settings.update")   { at, prompts, agent, flags, editBeforeStart }: set by the dialog to save. See
//                             patched there.
//   shared("status.refresh")   set to Date.now() by a view to read everything again now.
//   shared("status.refreshing")   whether that still runs.

import { div } from "gpui-kit";
import { appHome, checking, closeOverlay, exec, nextCommand, openOverlay, readTextFile, setShared, shared, window, writeTextFile } from "herdr";
import { everyWhileVisible, location } from "../shared/herdr.js";
import { SEARCHES, branchArgs, prAfter, pullsAfter, pullsArgs } from "./github.js";
import { linearArgs, parseLinear } from "./linear.js";
import { parseSettings, patched } from "./settings.js";

const POLL = 5000, LINEAR_POLL = 180_000, PR_POLL = 180_000, PULLS_POLL = 180_000;

// What the last refresh was for: the focused folder and what views want.
const wanted = () => { const { cwd, on } = location(); return JSON.stringify([on, cwd, shared("status.linear.want"), shared("status.linear.want.pulls"), shared("status.github.want"), shared("status.refresh"), shared("status.settings.update")?.at]); };

// Setting a shared value redraws every mod, so only when it changed.
function publish(key, value) {
  if (JSON.stringify(shared(key) ?? null) !== JSON.stringify(value)) setShared(key, value);
}

export default class Status {
  init(cx) {
    this.linear = new Map(); // { at, running, ids, urls, value } by folder: folders can have different keys.
    this.prs = new Map(); // { at, running, read } by branch, with read from prAfter.
    this.pulls = new Map(); // { at, running, value } by folder: folders can have different gh accounts.
    this.asked = shared("status.refresh") ?? 0; // The last refresh by hand that ran. Shared state outlives a restart.
    this.byHand = false;
    this.settingsAt = shared("status.settings.update")?.at ?? 0; // The last update that ran, the same way.
    if (checking()) return;
    everyWhileVisible(cx, "status", POLL, (cx) => this.refresh(cx));
    this.openSettings(cx);
    this.refresh(cx);
  }

  // The command agent-tasks.settings, from the palette. Here, because this view always shows and mod.open can't pass props.
  openSettings(cx) {
    cx.spawn(async () => {
      let open = null;
      for (;;) {
        if (await nextCommand() !== "settings") continue;
        if (open) closeOverlay(open);
        open = openOverlay({ mod: "agent-tasks", kind: "dialog", width: 600, props: { panel: "settings" } });
      }
    });
  }

  refresh(cx) {
    if (window()?.visible === false) return;
    this.shown = wanted();
    this.syncSettings(cx);
    const asked = shared("status.refresh") ?? 0, now = asked > this.asked;
    this.asked = asked;
    if (now) this.byHand = true;
    for (const branch of shared("status.github.want") ?? []) this.readPr(cx, branch, now);
    this.readLinear(cx, now);
    this.readPulls(cx, now);
    this.showProgress();
  }

  // Saves the dialog's update when there is a new one, then shares what the file has. Also on every poll, because the
  // person can edit the file.
  syncSettings(cx) {
    if (this.syncing) return;
    this.syncing = true;
    cx.spawn(async () => {
      const file = `${appHome()}/agent-tasks.json`, last = shared("status.settings");
      const update = shared("status.settings.update"), isNew = (update?.at ?? 0) > this.settingsAt;
      let next = { ...parseSettings(null), saved: null, failed: null, ...last, file };
      try {
        let text = await readTextFile(file);
        if (isNew) {
          try {
            const changed = patched(text, update);
            await writeTextFile(file, changed, text);
            text = changed;
            next.saved = update.at;
          } catch (e) { next.failed = { at: update.at, error: String(e?.message ?? e) }; }
        }
        next = { ...next, ...parseSettings(text), error: null };
      } catch (e) { next.error = String(e?.message ?? e); }
      if (isNew) this.settingsAt = update.at;
      publish("status.settings", next);
      this.syncing = false;
    });
  }

  // Only for a refresh by hand, so the panels' icons don't spin every 3 minutes.
  showProgress() {
    if (![...this.prs.values(), ...this.linear.values(), ...this.pulls.values()].some((x) => x.running)) this.byHand = false;
    publish("status.refreshing", this.byHand);
  }

  readPr(cx, branch, now) {
    const last = this.prs.get(branch);
    if (last && (last.running || (!now && Date.now() - last.at < PR_POLL))) return;
    const next = { at: Date.now(), running: true, read: last?.read ?? { value: null, at: null } }, [on, cwd, name] = JSON.parse(branch);
    this.prs.set(branch, next);
    cx.spawn(async () => {
      next.read = prAfter(name, await exec("sh", branchArgs(name), { cwd, on }).catch(() => null), next.read);
      next.running = false;
      publish("status.github", Object.fromEntries([...this.prs].map(([k, x]) => [k, x.read.value])));
      publish("status.github.at", Object.fromEntries([...this.prs].map(([k, x]) => [k, x.read.at])));
      this.showProgress();
    });
  }

  readLinear(cx, now) {
    const { cwd, on } = location();
    if (!cwd) return;
    const id = JSON.stringify([on, cwd]), last = this.linear.get(id);
    publish("status.linear", last?.value ?? null);
    // Another folder's keys can belong to another Linear workspace, so they aren't sent.
    const wants = [shared("status.linear.want"), shared("status.linear.want.pulls")].filter((x) => x?.at === id);
    const all = (name) => wants.some((x) => x[name]) ? [...new Set(wants.flatMap((x) => x[name] ?? []))] : last?.[name] ?? [];
    const ids = all("ids"), urls = all("urls");
    if (last?.running) return;
    if (last && !now && Date.now() - last.at < LINEAR_POLL && ids.every((x) => last.ids.includes(x)) && urls.every((x) => last.urls.includes(x))) return;
    const next = { at: Date.now(), running: true, ids, urls, value: last?.value ?? null };
    this.linear.set(id, next);
    cx.spawn(async () => {
      const r = await exec("sh", linearArgs(ids, urls), { cwd, on }).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
      const value = parseLinear(r);
      // After an error, the last issues are still useful.
      next.value = { ...value, issues: value.issues ?? next.value?.issues ?? [], named: value.named ?? next.value?.named ?? [],
        attached: value.attached ?? next.value?.attached ?? [], more: value.more ?? next.value?.more ?? false, at: value.error ? next.value?.at ?? null : Date.now(), cwd, on };
      next.running = false;
      const here = location();
      if (id === JSON.stringify([here.on, here.cwd])) publish("status.linear", next.value);
      this.showProgress();
    });
  }

  readPulls(cx, now) {
    const { cwd, on } = location();
    if (!cwd) return;
    const id = JSON.stringify([on, cwd]), last = this.pulls.get(id);
    publish("status.pulls", last?.value ?? null);
    if (last && (last.running || (!now && Date.now() - last.at < PULLS_POLL))) return;
    const next = { at: Date.now(), running: true, value: last?.value ?? null };
    this.pulls.set(id, next);
    const search = (text) => exec("sh", pullsArgs(text), { cwd, on }).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
    cx.spawn(async () => {
      const [mine, reviews] = await Promise.all([search(SEARCHES.mine), search(SEARCHES.reviews)]);
      next.value = { ...pullsAfter({ mine, reviews }, next.value), cwd, on };
      next.running = false;
      const here = location();
      if (id === JSON.stringify([here.on, here.cwd])) publish("status.pulls", next.value);
      this.showProgress();
    });
  }

  // Also runs when the focus moves or a view wants more. The issues must follow the focus at once, because agents
  // start in their folder.
  render(cx) {
    if (!checking() && window()?.visible !== false && wanted() !== this.shown) cx.spawn(async (cx) => this.refresh(cx));
    return div();
  }
}
