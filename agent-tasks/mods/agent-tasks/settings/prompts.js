// What the settings dialog saves, as patched in the status view's settings.js expects it.
// No Herdr imports, so node can test it.

// Returns only what changed, as { id: text }. Null goes back to the default.
export function changes(prompts, saved, texts) {
  const found = {};
  for (const { id, text } of prompts) {
    const typed = texts[id].trim(), next = !typed || typed === text ? null : typed;
    if (next !== (saved[id] ?? null)) found[id] = next;
  }
  return found;
}

// Returns only what changed, as { agent: flags }. Null removes an agent's flags.
export function flagChanges(saved, texts) {
  const found = {};
  for (const [key, text] of Object.entries(texts)) {
    const next = text.trim() || null;
    if (next !== (saved[key] ?? null)) found[key] = next;
  }
  return found;
}
