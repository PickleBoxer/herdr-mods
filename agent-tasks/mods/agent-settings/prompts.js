// What the settings dialog saves.
// No Herdr imports, so `node --test agent-tasks/tests/agent-settings/prompts.test.mjs` can run it.

// The prompts to save, by id, from the fields' texts. Null for one that goes back to its default: its text is the
// default or empty.
export function changes(prompts, saved, texts) {
  const found = {};
  for (const { id, text } of prompts) {
    const typed = texts[id].trim(), next = !typed || typed === text ? null : typed;
    if (next !== (saved[id] ?? null)) found[id] = next;
  }
  return found;
}
