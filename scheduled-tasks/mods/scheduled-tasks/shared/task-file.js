// Reads a scheduled task's file: "key: value" lines between two "---" lines, then the prompt.
// It is not full YAML. What it doesn't understand is an error, never ignored: a misspelled "deny" must not give a
// task more rights.
//
//   isTaskName    whether a file name (without .md) can be a task name. Herdr's terminal names have the same rule
//   NEW_TASK      the text of a paused task without values, to fill in with writeFields
//   PERMISSIONS   the values of its "permissions" field
//   parseSchedule the value of its "schedule" field, or throws an Error that says what is allowed
//   parseTask     the task and a list of errors. Use the task only when there are none. maxLate is in minutes, and
//                 the optional fields are null when they are not set
//   readFields    the prompt and every field but "enabled" as they are written in a file, also when they are wrong, but
//                 deny without its brackets. A missing field is empty. Null when the file has no field lines at all
//   writeFields   the text of a file with these values changed, and everything else as it was. An emptied field is removed
//   setEnabled    the same for its "enabled" field, with true or false
//
// No Herdr imports, so node can load it. It uses no node modules either, so the mod can load it too.

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
export const PERMISSIONS = ["auto", "acceptEdits", "manual"];
// The fields of the edit dialog.
const EDITED = ["folder", "schedule", "permissions", "model", "deny", "check", "max_late"];
const TOOL = /^[A-Za-z][\w*-]*(\([^(),]+\))?$/;

export const NEW_TASK = "---\nfolder:\nschedule:\nenabled: false\n---\n";

export const isTaskName = (name) => /^[a-z0-9_-]{1,32}$/.test(name);

// Each one returns the field's value, or throws an Error that says what is allowed.
const FIELDS = {
  folder(value) {
    if (!/^(~?\/|~$)/.test(value)) throw new Error("must start with / or ~/");
    return value;
  },
  schedule: parseSchedule,
  enabled(value) {
    if (value !== "true" && value !== "false") throw new Error("must be true or false");
    return value === "true";
  },
  permissions(value) {
    if (value === "bypassPermissions") throw new Error("bypassPermissions is not allowed, because nobody watches these runs");
    if (!PERMISSIONS.includes(value)) throw new Error(`must be ${PERMISSIONS.join(", ")}`);
    return value;
  },
  // Only the form, because Claude's list of models changes. It can't start with a dash, which would make it an option.
  model(value) {
    if (!/^[A-Za-z0-9][\w.:/@[\]-]*$/.test(value)) throw new Error("must be a model's name, like sonnet");
    return value;
  },
  deny(value) {
    const list = value.match(/^\[(.*)\]$/);
    if (!list) throw new Error("must be a list on one line, like [Write, mcp__example]");
    const tools = list[1].split(",").map((tool) => tool.trim());
    const wrong = tools.find((tool) => !TOOL.test(tool));
    if (wrong !== undefined) throw new Error(`"${wrong}" is not a tool name`);
    return tools;
  },
  check: (value) => value,
  max_late(value) {
    const [, amount, unit] = value.match(/^([1-9]\d{0,3})([mh])$/) ?? [];
    if (!amount) throw new Error("must be like 30m or 3h");
    return Number(amount) * (unit === "h" ? 60 : 1);
  },
};

// { type: "manual" }, { type: "hourly", minute }, { type: "days", days, hour, minute }, where day 0 is Sunday, or
// { type: "once", year, month, day, hour, minute }, where month 1 is January.
export function parseSchedule(value) {
  if (value === "manual") return { type: "manual" };
  const hourly = value.match(/^hourly :([0-5]\d)$/);
  if (hourly) return { type: "hourly", minute: Number(hourly[1]) };
  const once = value.match(/^once (\d{4})-(\d\d)-(\d\d) ([01]\d|2[0-3]):([0-5]\d)$/);
  if (once) return parseOnce(once.slice(1).map(Number));
  const [, when, hour, minute] = value.match(/^(\S+) ([01]\d|2[0-3]):([0-5]\d)$/) ?? [];
  const days = when && parseDays(when);
  if (!days) throw new Error("must be daily HH:MM, weekdays HH:MM, mon,thu HH:MM, hourly :MM, once YYYY-MM-DD HH:MM or manual");
  return { type: "days", days, hour: Number(hour), minute: Number(minute) };
}

function parseOnce([year, month, day, hour, minute]) {
  // A Date turns 30 February into a day in March.
  const date = new Date(year, month - 1, day);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) throw new Error("has a date that does not exist");
  return { type: "once", year, month, day, hour, minute };
}

function parseDays(when) {
  if (when === "daily") return EVERY_DAY;
  if (when === "weekdays") return WEEKDAYS;
  const days = when.split(",").map((day) => DAYS.indexOf(day));
  return days.includes(-1) || new Set(days).size < days.length ? null : days.sort();
}

export function parseTask(text) {
  const errors = [], values = {};
  const lines = text.split(/\r?\n/);
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end < 0) return { task: null, errors: ["must start with fields between two --- lines"] };

  lines.slice(1, end).forEach((line, i) => {
    if (!line.trim()) return;
    const [, key, value] = line.match(/^(\w+):(?:\s+(.*?))?\s*$/) ?? [];
    if (!key) errors.push(`line ${i + 2}: must be "field: value"`);
    else if (!Object.hasOwn(FIELDS, key)) errors.push(`${key}: unknown field`);
    else if (Object.hasOwn(values, key)) errors.push(`${key}: set twice`);
    else values[key] = readField(key, value, errors);
  });
  for (const key of ["folder", "schedule"]) if (!Object.hasOwn(values, key)) errors.push(`${key}: missing`);
  const prompt = lines.slice(end + 1).join("\n").trim();
  if (!prompt) errors.push("the prompt is missing");

  const { folder, schedule, enabled = false, permissions = null, model = null, deny = null, check = null } = values;
  const { max_late: maxLate = null } = values;
  return { task: { folder, schedule, enabled, permissions, model, deny, check, maxLate, prompt }, errors };
}

// The line of the second ---, or -1.
const endOfFields = (lines) => lines[0].trimEnd() === "---" ? lines.findIndex((line, i) => i > 0 && line.trimEnd() === "---") : -1;

const fieldLine = (lines, end, key) => lines.findIndex((line, i) => i > 0 && i < end && line.startsWith(`${key}:`));

function writtenFields(text) {
  const lines = text.split("\n"), end = endOfFields(lines);
  if (end < 0) return null;
  const value = (key) => lines[fieldLine(lines, end, key)]?.slice(key.length + 1).trim() ?? "";
  const fields = Object.fromEntries(EDITED.map((key) => [key, value(key)]));
  return { ...fields, prompt: lines.slice(end + 1).join("\n").trim() };
}

export function readFields(text) {
  const written = writtenFields(text);
  return written && { ...written, deny: written.deny.replace(/^\[(.*)\]$/, "$1") };
}

export function writeFields(text, { prompt, ...fields }) {
  const before = writtenFields(text);
  if (!before) return text;
  for (const [key, value] of Object.entries(fields)) {
    const written = key === "deny" && value ? `[${value}]` : value;
    if (written !== before[key]) text = written ? setField(text, key, written) : removeField(text, key);
  }
  if (prompt === undefined || prompt.trim() === before.prompt) return text;
  const lines = text.split("\n");
  return `${lines.slice(0, endOfFields(lines) + 1).join("\n")}\n${prompt.trim()}\n`;
}

export const setEnabled = (text, enabled) => setField(text, "enabled", enabled);

function setField(text, key, value) {
  const lines = text.split("\n"), end = endOfFields(lines);
  if (end < 0) return text;
  const at = fieldLine(lines, end, key);
  const line = `${key}: ${value}${lines[end].endsWith("\r") ? "\r" : ""}`;
  return (at < 0 ? lines.toSpliced(end, 0, line) : lines.with(at, line)).join("\n");
}

// Every line of it, so that a field that was set twice doesn't come back with its other value.
function removeField(text, key) {
  const lines = text.split("\n"), end = endOfFields(lines);
  return lines.filter((line, i) => i === 0 || i >= end || !line.startsWith(`${key}:`)).join("\n");
}

// Returns null after an error, so that the field still counts as set.
function readField(key, value, errors) {
  try {
    if (!value) throw new Error("has no value");
    // YAML would drop the quotes and a shell would not, so neither reading is safe.
    if (/^["']/.test(value)) throw new Error("must not start with a quote");
    return FIELDS[key](value);
  } catch (e) {
    errors.push(`${key}: ${e.message}`);
    return null;
  }
}
