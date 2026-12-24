// What the settings dialog saves, as patched in the status mod's settings.js expects it.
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

// The flags to save, by agent, from the fields' texts. Null for an agent that has none anymore.
export function flagChanges(saved, texts) {
  const found = {};
  for (const [key, text] of Object.entries(texts)) {
    const next = text.trim() || null;
    if (next !== (saved[key] ?? null)) found[key] = next;
  }
  return found;
}

// The agent that starts, from knownAgents(): the picked one when it's installed, else the usual one. The panels pick the same way.
export function startedAgent(known, picked) {
  const installed = known.filter((a) => a.installed);
  return installed.find((a) => a.key === picked) ?? installed.find((a) => a.key === "claude") ?? installed[0] ?? null;
}
