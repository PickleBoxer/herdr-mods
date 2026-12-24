// Reads and changes the settings file, agent-tasks.json. It has only what the person changed, so new defaults still
// reach the rest. No Herdr imports, so `node --test agent-tasks/tests/status/settings.test.mjs` can run it.

const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);

// The whole file, also what this version doesn't know. Throws when it's broken, so nobody overwrites it.
function read(text) {
  const file = text === null ? {} : JSON.parse(text);
  if (!isObject(file)) throw new Error("The settings file must have a JSON object");
  return file;
}

// Text is null without a file.
export function parseSettings(text) {
  const { prompts } = read(text);
  return { prompts: Object.fromEntries(Object.entries(isObject(prompts) ? prompts : {}).filter(([, x]) => typeof x === "string")) };
}

// The file's new text with these prompts, by id. Null removes one.
export function patched(text, prompts) {
  const file = read(text), all = { ...(isObject(file.prompts) ? file.prompts : {}), ...prompts };
  return `${JSON.stringify({ ...file, prompts: Object.fromEntries(Object.entries(all).filter(([, x]) => x !== null)) }, null, 2)}\n`;
}
