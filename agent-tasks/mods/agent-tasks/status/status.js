// Reads what several views show and shares it, so each of them doesn't ask on its own. Draws nothing yet.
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
import { appHome, checking, closeOverlay, exec, nextCommand, openOverlay, readTextFile, setShared, shared, window,
  writeTextFile } from "herdr";
import { everyWhileVisible, location } from "../shared/herdr.js";
import { switchBoard, switchScheduled } from "../shared/navigate.js";
import { failedRun } from "../shared/shell.js";
import { TimedReads } from "../shared/timed-reads.js";
import { SEARCHES, branchArgs, prAfter, pullsAfter, pullsArgs } from "./github.js";
import { linearArgs, parseLinear } from "./linear.js";
import { parseSettings, patched } from "./settings.js";

const POLL = 5000, LINEAR_POLL = 180_000, PR_POLL = 180_000, PULLS_POLL = 180_000;

const WANTS = ["status.linear.want", "status.linear.want.pulls", "status.github.want", "status.refresh"];

function wanted() {
  const { cwd, on } = location();
  return JSON.stringify([on, cwd, ...WANTS.map((name) => shared(name)), shared("status.settings.update")?.at]);
}

// The focused folder, or null.
function folderId() {
  const { cwd, on } = location();
  return cwd ? JSON.stringify([on, cwd]) : null;
}

// Setting a shared value redraws every mod, so only when it changed.
function publish(key, value) {
  if (JSON.stringify(shared(key) ?? null) !== JSON.stringify(value)) setShared(key, value);
}

export default class Status {
  init(cx) {
    this.linear = new TimedReads(LINEAR_POLL); // By folder: folders can have different keys.
    this.linearAsked = new Map(); // The { ids, urls } of the last read, by folder.
    this.prs = new TimedReads(PR_POLL, { value: null, at: null }); // By branch, from prAfter.
    this.pulls = new TimedReads(PULLS_POLL); // By folder: folders can have different gh accounts.
    this.asked = shared("status.refresh") ?? 0; // The last refresh by hand that ran. Shared state outlives a restart.
    this.byHand = false;
    this.settingsAt = shared("status.settings.update")?.at ?? 0; // The last update that ran, the same way.
    if (checking()) return;
    everyWhileVisible(cx, "status", POLL, (cx) => this.refresh(cx));
    this.takeCommands(cx);
    this.refresh(cx);
  }

  // Commands reach only shown copies, and this view always shows.
  takeCommands(cx) {
    cx.spawn(async () => {
      let open = null;
      for (;;) {
        const command = await nextCommand();
        if (command === "board") switchBoard();
        if (command === "scheduled") await switchScheduled();
        if (command !== "settings") continue;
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

  // Also runs on every poll, because the person can edit the file.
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
    if (![this.prs, this.linear, this.pulls].some((x) => x.isRunning())) this.byHand = false;
    publish("status.refreshing", this.byHand);
  }

  readPr(cx, branch, now) {
    const [on, cwd, name] = JSON.parse(branch);
    const read = async (last) => prAfter(name, await exec("sh", branchArgs(name), { cwd, on }).catch(() => null), last);
    this.prs.read(cx, branch, read, () => {
      publish("status.github", Object.fromEntries(this.prs.values().map(([key, x]) => [key, x.value])));
      publish("status.github.at", Object.fromEntries(this.prs.values().map(([key, x]) => [key, x.at])));
      this.showProgress();
    }, now);
  }

  // Shares the focused folder's value as name, now and after the read. Read gets the last value and exec's options.
  readFolder(cx, reads, name, read, now) {
    const { cwd, on } = location(), id = folderId();
    publish(name, reads.value(id));
    return reads.read(cx, id, async (last) => ({ ...await read(last, { cwd, on }), cwd, on }), () => {
      if (id === folderId()) publish(name, reads.value(id));
      this.showProgress();
    }, now);
  }

  readLinear(cx, now) {
    const id = folderId(), last = this.linearAsked.get(id);
    if (!id) return;
    const wants = [shared("status.linear.want"), shared("status.linear.want.pulls")].filter((x) => x?.at === id);
    const all = (name) => wants.some((x) => x[name]) ? [...new Set(wants.flatMap((x) => x[name] ?? []))] : last?.[name] ?? [];
    const ids = all("ids"), urls = all("urls");
    const known = last && ids.every((x) => last.ids.includes(x)) && urls.every((x) => last.urls.includes(x));
    const started = this.readFolder(cx, this.linear, "status.linear", async (last, options) => {
      const value = parseLinear(await exec("sh", linearArgs(ids, urls), options).catch(failedRun));
      const before = last ?? { issues: [], named: [], attached: [], more: false, at: null };
      return { ...value, issues: value.issues ?? before.issues, named: value.named ?? before.named,
        attached: value.attached ?? before.attached, more: value.more ?? before.more, at: value.error ? before.at : Date.now() };
    }, now || !known);
    if (started) this.linearAsked.set(id, { ids, urls });
  }

  readPulls(cx, now) {
    if (!folderId()) return;
    this.readFolder(cx, this.pulls, "status.pulls", async (last, options) => {
      const search = (text) => exec("sh", pullsArgs(text), options).catch(failedRun);
      const [mine, reviews] = await Promise.all([search(SEARCHES.mine), search(SEARCHES.reviews)]);
      return pullsAfter({ mine, reviews }, last);
    }, now);
  }

  // The issues must follow the focus at once, because agents start in their folder.
  render(cx) {
    if (!checking() && window()?.visible !== false && wanted() !== this.shown) cx.spawn(async (cx) => this.refresh(cx));
    return div();
  }
}
