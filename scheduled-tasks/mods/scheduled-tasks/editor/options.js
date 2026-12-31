// What the menus of the edit dialog offer, and which settings are advanced.
//
//   MODES, MODELS, LATE options as [value, label, hint]. An empty value removes the field from the file
//   withValue          the options, with this value added when the file has another one, so that it isn't lost
//   folderOptions      the folders, the one of the task and PICK_FOLDER, which stands for the system's folder picker
//   shortPath          a path with ~ for the home folder
//   movedTo            the item that a key goes to from this one, around the ends. Null for a key that doesn't move
//                      and for an empty list
//   startRows          how many rows the instructions open with, so that the dialog doesn't grow right after it opens
//   usesAdvanced       whether a task has a value in one of the advanced settings, which then show at once
//   isAdvancedError    whether an error from the script is about one of them
//
// No Herdr imports, so node can load it.

const ADVANCED = ["deny", "check", "max_late"];

export const MODES = [
  ["", "Default permissions", "What your own Claude settings say"],
  ["auto", "Auto", "Claude decides what is safe to run"],
  ["acceptEdits", "Accept edits", "Edits files without asking"],
  // Not "Manual", because a schedule can be manual too.
  ["manual", "Ask first", "Waits for you before each action"],
];

// Aliases, which stay the latest model of their kind.
export const MODELS = [
  ["", "Default model", "What your own Claude settings say"],
  ["fable", "Fable"], ["opus", "Opus"], ["sonnet", "Sonnet"], ["haiku", "Haiku"],
];

export const LATE = [["", "No limit"], ["30m", "30 minutes"], ["1h", "1 hour"], ["3h", "3 hours"], ["12h", "12 hours"]];

export const withValue = (options, value) => options.some(([x]) => x === value) ? options : [...options, [value, value]];

// Not a path, so no folder can have this value.
export const PICK_FOLDER = "pick";

export const shortPath = (path, home) => path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;

// The task's own folder keeps its text from the file, which can be a full path, so that saving doesn't change it.
export function folderOptions(folders, value, home) {
  const own = shortPath(value, home);
  const paths = [...new Set([...folders.map((path) => shortPath(path, home)), ...(own ? [own] : [])])];
  return [...paths.map((path) => [path === own ? value : path, path.split("/").filter(Boolean).at(-1) ?? path, path]),
    [PICK_FOLDER, own ? "Choose another folder…" : "Choose a folder…"]];
}

export function movedTo(key, at, count) {
  if (!count) return null;
  const to = { down: (at + 1) % count, up: (at + count - 1) % count, home: 0, end: count - 1 };
  return Object.hasOwn(to, key) ? to[key] : null;
}

export const MIN_ROWS = 6, MAX_ROWS = 16;
// Fewer than fit in the 580 px dialog, because a row too many is better than one that is added after the first frame.
const ROW_LENGTH = 66;

// Herdr knows only after the first frame where the lines wrap.
export function startRows(text) {
  const rows = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / ROW_LENGTH)), 0);
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, rows));
}

export const usesAdvanced = (fields) => ADVANCED.some((key) => Boolean(fields[key]));

export const isAdvancedError = (error) => error.split("\n").some((line) => ADVANCED.some((key) => line.startsWith(`${key}:`)));
