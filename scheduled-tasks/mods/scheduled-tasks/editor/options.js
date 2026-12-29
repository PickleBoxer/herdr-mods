// What the menus of the edit dialog offer, and which settings are advanced.
//
//   MODES, LATE        options as [value, label, hint]. An empty value removes the field from the file
//   withValue          the options, with this value added when the file has another one, so that it isn't lost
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

export const LATE = [["", "No limit"], ["30m", "30 minutes"], ["1h", "1 hour"], ["3h", "3 hours"], ["12h", "12 hours"]];

export const withValue = (options, value) => options.some(([x]) => x === value) ? options : [...options, [value, value]];

export const usesAdvanced = (fields) => ADVANCED.some((key) => Boolean(fields[key]));

export const isAdvancedError = (error) => error.split("\n").some((line) => ADVANCED.some((key) => line.startsWith(`${key}:`)));
