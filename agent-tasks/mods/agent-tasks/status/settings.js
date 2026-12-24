// Reads and changes the settings file, agent-tasks.json. It has only what the person changed, so new defaults still
// reach the rest. No Herdr imports, so `node --test agent-tasks/tests/status/settings.test.mjs` can run it.
//
//   { "prompts": { "<id>": "..." }, "agent": "<key>", "flags": { "<key>": "--a b" }, "editBeforeStart": true }

const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const texts = (x) => Object.fromEntries(Object.entries(isObject(x) ? x : {}).filter(([, text]) => typeof text === "string"));

// The whole file, also what this version doesn't know. Throws when it's broken, so nobody overwrites it.
function read(text) {
  const file = text === null ? {} : JSON.parse(text);
  if (!isObject(file)) throw new Error("The settings file must have a JSON object");
  return file;
}

// Splits flags at spaces, but not inside quotes. No other shell syntax, because no shell runs them.
export function splitFlags(text) {
  const found = [];
  let word = null, quote = null;
  for (const c of text) {
    if (quote) { if (c === quote) quote = null; else word += c; }
    else if (c === '"' || c === "'") { quote = c; word ??= ""; }
    else if (/\s/.test(c)) { if (word !== null) found.push(word); word = null; }
    else word = (word ?? "") + c;
  }
  if (quote) throw new Error(`The flags have a ${quote} without a second one: ${text}`);
  return word === null ? found : [...found, word];
}

// Text is null without a file. Args are the flags as a list, by agent.
export function parseSettings(text) {
  const { prompts, agent, flags, editBeforeStart } = read(text), all = texts(flags);
  return { prompts: texts(prompts), agent: typeof agent === "string" ? agent : null, flags: all, editBeforeStart: editBeforeStart === true,
    args: Object.fromEntries(Object.entries(all).map(([key, x]) => [key, splitFlags(x)])) };
}

// The file's new text with this change: { prompts, agent, flags, editBeforeStart }, each optional. Null removes an
// agent, a prompt or an agent's flags. Throws when the result can't be used.
export function patched(text, { prompts, agent, flags, editBeforeStart }) {
  const file = read(text);
  const merged = (old, change) => Object.fromEntries(Object.entries({ ...(isObject(old) ? old : {}), ...change }).filter(([, x]) => x !== null));
  if (prompts) file.prompts = merged(file.prompts, prompts);
  if (flags) file.flags = merged(file.flags, flags);
  if (agent) file.agent = agent;
  if (agent === null) delete file.agent;
  if (editBeforeStart) file.editBeforeStart = true;
  if (editBeforeStart === false) delete file.editBeforeStart;
  const next = `${JSON.stringify(file, null, 2)}\n`;
  parseSettings(next);
  return next;
}
